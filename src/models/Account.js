const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const accountSchema = new mongoose.Schema({
  accountId: {
    type: String,
    unique: true,
    default: () => `ACC${Math.floor(1000 + Math.random() * 9000)}`
  },
  holderName: {
    type: String,
    required: [true, 'Holder name is required'],
    trim: true,
    minlength: 2,
    maxlength: 100
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true
  },
  balance: {
    type: Number,
    required: true,
    default: 0,
    min: [0, 'Balance cannot be negative']
  },
  // Optimistic concurrency version field
  version: {
    type: Number,
    default: 0
  },
  isActive: {
    type: Boolean,
    default: true
  },
  avatar: {
    type: String,
    default: ''
  }
}, {
  timestamps: true,
  // Disable mongoose's built-in __v, we use our own version field
  versionKey: false
});

// Index for fast lookup
accountSchema.index({ accountId: 1 });
accountSchema.index({ email: 1 });

// Virtual for formatted balance
accountSchema.virtual('formattedBalance').get(function () {
  return `$${this.balance.toFixed(2)}`;
});

// Static method: find with optimistic lock check
accountSchema.statics.findByAccountId = function (accountId) {
  return this.findOne({ accountId, isActive: true });
};

const Account = mongoose.model('Account', accountSchema);

module.exports = Account;
