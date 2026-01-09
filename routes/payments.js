const express = require('express');
const router = express.Router();

// Mock payment controller for now
const paymentController = {
  initiateMTNPayment: async (paymentData) => {
    console.log('Mock: Initiating MTN payment:', paymentData);
    // This is a mock - replace with actual MTN integration
    return {
      success: true,
      transactionId: paymentData.admissionReference,
      message: 'Mock: Payment request would be sent to MTN Mobile Money',
      provider: 'mtn'
    };
  },
  
  checkMTNPaymentStatus: async (transactionId) => {
    console.log('Mock: Checking payment status:', transactionId);
    return {
      transactionId,
      paymentStatus: 'pending',
      provider: 'mtn'
    };
  }
};

router.post('/initiate', async (req, res) => {
  try {
    const { method, amount, phoneNumber, admissionReference, studentName } = req.body;
    
    console.log('Payment initiation request:', { method, amount, phoneNumber, admissionReference });

    if (method !== 'mtn') {
      return res.status(400).json({
        success: false,
        message: 'Only MTN Mobile Money is currently supported'
      });
    }

    const paymentData = {
      amount,
      phoneNumber,
      admissionReference,
      studentName
    };

    const result = await paymentController.initiateMTNPayment(paymentData);
    
    res.json(result);
  } catch (error) {
    console.error('Payment initiation error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error during payment initiation'
    });
  }
});

router.get('/status/:transactionId', async (req, res) => {
  try {
    const { transactionId } = req.params;
    const { provider } = req.query;
    
    console.log('Status check request:', { transactionId, provider });

    if (provider !== 'mtn') {
      return res.status(400).json({
        success: false,
        message: 'Only MTN provider is supported'
      });
    }

    const status = await paymentController.checkMTNPaymentStatus(transactionId);
    res.json(status);
  } catch (error) {
    console.error('Status check error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check payment status'
    });
  }
});

router.post('/webhook/mtn', async (req, res) => {
  try {
    const { externalId, status } = req.body;
    
    console.log(`MTN Webhook Received: ${externalId} - ${status}`);
    
    res.status(200).json({ success: true });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ success: false });
  }
});

module.exports = router;