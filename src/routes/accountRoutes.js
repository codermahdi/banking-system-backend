const express = require('express');
const router = express.Router();
const {
  getAllAccounts,
  getAccount,
  createAccount,
  getAccountTransactions,
  getStats
} = require('../controllers/accountController');

router.get('/stats/overview', getStats);
router.get('/', getAllAccounts);
router.post('/', createAccount);
router.get('/:accountId', getAccount);
router.get('/:accountId/transactions', getAccountTransactions);

module.exports = router;
