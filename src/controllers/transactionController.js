const Transaction = require('../models/Transaction');
const { processDeposit, processWithdraw, processTransfer } = require('../services/transactionService');

// POST /api/transactions
const createTransaction = async (req, res, next) => {
  try {
    const { type, accountId, fromAccountId, toAccountId, amount, description } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid amount' });
    }

    let result;

    switch (type) {
      case 'deposit':
        if (!accountId) return res.status(400).json({ success: false, message: 'accountId required for deposit' });
        result = await processDeposit(accountId, amount, description);
        break;

      case 'withdraw':
        if (!accountId) return res.status(400).json({ success: false, message: 'accountId required for withdrawal' });
        result = await processWithdraw(accountId, amount, description);
        break;

      case 'transfer':
        if (!fromAccountId || !toAccountId) {
          return res.status(400).json({ success: false, message: 'fromAccountId and toAccountId required for transfer' });
        }
        result = await processTransfer(fromAccountId, toAccountId, amount, description);
        break;

      default:
        return res.status(400).json({ success: false, message: 'Invalid transaction type. Use: deposit, withdraw, transfer' });
    }

    res.status(201).json({ success: true, message: 'Transaction completed successfully', data: result });
  } catch (err) {
    if (err.message === 'INSUFFICIENT_FUNDS') {
      return res.status(422).json({ success: false, message: 'Insufficient funds', code: 'INSUFFICIENT_FUNDS' });
    }
    if (err.message === 'Account not found' || err.message.includes('not found')) {
      return res.status(404).json({ success: false, message: err.message });
    }
    next(err);
  }
};

// GET /api/transactions
const getAllTransactions = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;
    const { status, type } = req.query;

    const filter = {};
    if (status) filter.status = status;
    if (type) filter.type = type;

    const [transactions, total] = await Promise.all([
      Transaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Transaction.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: transactions,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/transactions/:transactionId
const getTransaction = async (req, res, next) => {
  try {
    const txn = await Transaction.findOne({ transactionId: req.params.transactionId });
    if (!txn) return res.status(404).json({ success: false, message: 'Transaction not found' });
    res.json({ success: true, data: txn });
  } catch (err) {
    next(err);
  }
};

module.exports = { createTransaction, getAllTransactions, getTransaction };
