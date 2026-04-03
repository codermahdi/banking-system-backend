const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  transactionId: {
    type: String,
    unique: true,
    default: () => `TXN${Date.now()}${Math.floor(Math.random() * 1000)}`
  },
  type: {
    type: String,
    enum: ['deposit', 'withdraw', 'transfer'],
    required: true
  },
  amount: {
    type: Number,
    required: true,
    min: [0.01, 'Amount must be greater than 0']
  },
  fromAccount: {
    type: String,
    ref: 'Account',
    default: null
  },
  toAccount: {
    type: String,
    ref: 'Account',
    default: null
  },
  status: {
    type: String,
    enum: ['pending', 'completed', 'failed'],
    default: 'pending'
  },
  description: {
    type: String,
    default: ''
  },
  failureReason: {
    type: String,
    default: null
  },
  balanceAfter: {
    type: Number,
    default: null
  },
  // Snapshot of version at time of transaction for audit
  versionSnapshot: {
    type: Number,
    default: null
  },
  retryCount: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true,
  versionKey: false
});

transactionSchema.index({ fromAccount: 1, createdAt: -1 });
transactionSchema.index({ toAccount: 1, createdAt: -1 });
transactionSchema.index({ transactionId: 1 });
transactionSchema.index({ status: 1 });

const Transaction = mongoose.model('Transaction', transactionSchema);

module.exports = Transaction;
