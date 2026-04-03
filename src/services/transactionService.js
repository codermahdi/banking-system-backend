const mongoose = require('mongoose');
const Account = require('../models/Account');
const Transaction = require('../models/Transaction');
const { emitEvent } = require('./socketService');

const MAX_RETRY = 5;
const RETRY_DELAY_MS = 50;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * OPTIMISTIC LOCKING STRATEGY
 * ─────────────────────────────────────────────────────────────────
 * 1. Read account with current version (e.g., version = 3)
 * 2. Compute new balance
 * 3. Attempt atomic update: WHERE accountId=X AND version=3
 *    → If matched (nModified=1): success, version becomes 4
 *    → If not matched (nModified=0): another request changed the
 *      version between steps 1 & 3 → retry up to MAX_RETRY times
 * ─────────────────────────────────────────────────────────────────
 */

// ── Deposit ──────────────────────────────────────────────────────
const processDeposit = async (accountId, amount, description = '') => {
  let retries = 0;

  while (retries < MAX_RETRY) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        // 1. Read current state
        const account = await Account.findOne({ accountId, isActive: true }).session(session);
        if (!account) throw new Error('Account not found');

        const currentVersion = account.version;
        const newBalance = account.balance + amount;

        // 2. Atomic update with version check (optimistic lock)
        const updated = await Account.findOneAndUpdate(
          { accountId, version: currentVersion },
          { $set: { balance: newBalance }, $inc: { version: 1 } },
          { new: true, session }
        );

        if (!updated) {
          throw new Error('VERSION_CONFLICT');
        }

        // 3. Record transaction
        const [txn] = await Transaction.create([{
          type: 'deposit',
          amount,
          toAccount: accountId,
          status: 'completed',
          description: description || 'Deposit',
          balanceAfter: newBalance,
          versionSnapshot: currentVersion + 1
        }], { session });

        result = { account: updated, transaction: txn };
      });

      // 4. Emit real-time events
      emitEvent('transaction:created', result.transaction);
      emitEvent('balance:updated', {
        accountId,
        balance: result.account.balance,
        version: result.account.version
      });

      return result;
    } catch (err) {
      if (err.message === 'VERSION_CONFLICT' && retries < MAX_RETRY - 1) {
        retries++;
        await sleep(RETRY_DELAY_MS * retries);
        continue;
      }
      // Log failed transaction
      await _recordFailedTransaction('deposit', null, accountId, amount, err.message, description);
      throw err;
    } finally {
      session.endSession();
    }
  }
};

// ── Withdraw ─────────────────────────────────────────────────────
const processWithdraw = async (accountId, amount, description = '') => {
  let retries = 0;

  while (retries < MAX_RETRY) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        const account = await Account.findOne({ accountId, isActive: true }).session(session);
        if (!account) throw new Error('Account not found');

        // Insufficient funds check
        if (account.balance < amount) {
          throw new Error('INSUFFICIENT_FUNDS');
        }

        const currentVersion = account.version;
        const newBalance = account.balance - amount;

        const updated = await Account.findOneAndUpdate(
          { accountId, version: currentVersion },
          { $set: { balance: newBalance }, $inc: { version: 1 } },
          { new: true, session }
        );

        if (!updated) {
          throw new Error('VERSION_CONFLICT');
        }

        const [txn] = await Transaction.create([{
          type: 'withdraw',
          amount,
          fromAccount: accountId,
          status: 'completed',
          description: description || 'Withdrawal',
          balanceAfter: newBalance,
          versionSnapshot: currentVersion + 1
        }], { session });

        result = { account: updated, transaction: txn };
      });

      emitEvent('transaction:created', result.transaction);
      emitEvent('balance:updated', {
        accountId,
        balance: result.account.balance,
        version: result.account.version
      });

      return result;
    } catch (err) {
      if (err.message === 'VERSION_CONFLICT' && retries < MAX_RETRY - 1) {
        retries++;
        await sleep(RETRY_DELAY_MS * retries);
        continue;
      }
      await _recordFailedTransaction('withdraw', accountId, null, amount, err.message, description);
      emitEvent('transaction:failed', { accountId, amount, reason: err.message });
      throw err;
    } finally {
      session.endSession();
    }
  }
};

// ── Transfer ─────────────────────────────────────────────────────
const processTransfer = async (fromAccountId, toAccountId, amount, description = '') => {
  if (fromAccountId === toAccountId) throw new Error('Cannot transfer to the same account');

  let retries = 0;

  while (retries < MAX_RETRY) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        // Lock both accounts in consistent order to avoid deadlock
        const ids = [fromAccountId, toAccountId].sort();
        const accounts = await Account.find(
          { accountId: { $in: ids }, isActive: true }
        ).session(session);

        const fromAcc = accounts.find(a => a.accountId === fromAccountId);
        const toAcc = accounts.find(a => a.accountId === toAccountId);

        if (!fromAcc) throw new Error('Source account not found');
        if (!toAcc) throw new Error('Destination account not found');
        if (fromAcc.balance < amount) throw new Error('INSUFFICIENT_FUNDS');

        const fromVersion = fromAcc.version;
        const toVersion = toAcc.version;

        // Atomic debit
        const updatedFrom = await Account.findOneAndUpdate(
          { accountId: fromAccountId, version: fromVersion },
          { $set: { balance: fromAcc.balance - amount }, $inc: { version: 1 } },
          { new: true, session }
        );
        if (!updatedFrom) throw new Error('VERSION_CONFLICT');

        // Atomic credit
        const updatedTo = await Account.findOneAndUpdate(
          { accountId: toAccountId, version: toVersion },
          { $set: { balance: toAcc.balance + amount }, $inc: { version: 1 } },
          { new: true, session }
        );
        if (!updatedTo) throw new Error('VERSION_CONFLICT');

        const [txn] = await Transaction.create([{
          type: 'transfer',
          amount,
          fromAccount: fromAccountId,
          toAccount: toAccountId,
          status: 'completed',
          description: description || 'Transfer',
          balanceAfter: updatedFrom.balance,
          versionSnapshot: fromVersion + 1
        }], { session });

        result = { fromAccount: updatedFrom, toAccount: updatedTo, transaction: txn };
      });

      emitEvent('transaction:created', result.transaction);
      emitEvent('balance:updated', { accountId: fromAccountId, balance: result.fromAccount.balance, version: result.fromAccount.version });
      emitEvent('balance:updated', { accountId: toAccountId, balance: result.toAccount.balance, version: result.toAccount.version });

      return result;
    } catch (err) {
      if (err.message === 'VERSION_CONFLICT' && retries < MAX_RETRY - 1) {
        retries++;
        await sleep(RETRY_DELAY_MS * retries);
        continue;
      }
      await _recordFailedTransaction('transfer', fromAccountId, toAccountId, amount, err.message, description);
      emitEvent('transaction:failed', { fromAccountId, toAccountId, amount, reason: err.message });
      throw err;
    } finally {
      session.endSession();
    }
  }
};

// ── Helper: record failed transaction ────────────────────────────
const _recordFailedTransaction = async (type, fromAccount, toAccount, amount, reason, description) => {
  try {
    await Transaction.create({
      type,
      amount,
      fromAccount,
      toAccount,
      status: 'failed',
      description,
      failureReason: reason
    });
  } catch (_) { /* silent */ }
};

module.exports = { processDeposit, processWithdraw, processTransfer };
