const express = require('express');
const router = express.Router();
const { createTransaction, getAllTransactions, getTransaction } = require('../controllers/transactionController');

router.post('/', createTransaction);
router.get('/', getAllTransactions);
router.get('/:transactionId', getTransaction);

module.exports = router;
