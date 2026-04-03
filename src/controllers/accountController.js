const Account = require('../models/Account');
const Transaction = require('../models/Transaction');

// GET /api/accounts
const getAllAccounts = async (req, res, next) => {
  try {
    const accounts = await Account.find({ isActive: true })
      .select('-__v')
      .sort({ createdAt: -1 });
    res.json({ success: true, count: accounts.length, data: accounts });
  } catch (err) {
    next(err);
  }
};

// GET /api/accounts/:accountId
const getAccount = async (req, res, next) => {
  try {
    const account = await Account.findByAccountId(req.params.accountId);
    if (!account) return res.status(404).json({ success: false, message: 'Account not found' });
    res.json({ success: true, data: account });
  } catch (err) {
    next(err);
  }
};

// POST /api/accounts
const createAccount = async (req, res, next) => {
  try {
    const { holderName, email, initialBalance = 0 } = req.body;

    const existing = await Account.findOne({ email });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Email already registered' });
    }

    const account = await Account.create({
      holderName,
      email,
      balance: initialBalance,
      avatar: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(holderName)}`
    });

    res.status(201).json({ success: true, message: 'Account created successfully', data: account });
  } catch (err) {
    next(err);
  }
};

// GET /api/accounts/:accountId/transactions
const getAccountTransactions = async (req, res, next) => {
  try {
    const { accountId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const query = {
      $or: [{ fromAccount: accountId }, { toAccount: accountId }]
    };

    const [transactions, total] = await Promise.all([
      Transaction.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Transaction.countDocuments(query)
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

// GET /api/accounts/stats/overview
const getStats = async (req, res, next) => {
  try {
    const [accounts, transactions] = await Promise.all([
      Account.find({ isActive: true }),
      Transaction.find({})
    ]);

    const totalBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
    const completed = transactions.filter(t => t.status === 'completed');
    const failed = transactions.filter(t => t.status === 'failed');
    const totalVolume = completed.reduce((sum, t) => sum + t.amount, 0);

    res.json({
      success: true,
      data: {
        totalAccounts: accounts.length,
        totalBalance,
        totalTransactions: transactions.length,
        completedTransactions: completed.length,
        failedTransactions: failed.length,
        totalVolume,
        successRate: transactions.length > 0
          ? ((completed.length / transactions.length) * 100).toFixed(1)
          : 100
      }
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { getAllAccounts, getAccount, createAccount, getAccountTransactions, getStats };
