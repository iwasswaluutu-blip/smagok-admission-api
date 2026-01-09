const express = require('express');
const router = express.Router();
const PaymentController = require('../controllers/paymentController');

// Initiate payment
router.post('/initiate', PaymentController.initiatePayment);

// Check payment status
router.get('/status/:payment_code', PaymentController.checkPaymentStatus);

// Payment webhook for providers
router.post('/webhook', PaymentController.paymentWebhook);

module.exports = router;