// Backend: payments.js (or similar)

const axios = require('axios');
const crypto = require('crypto');

// Zengapay credentials from dashboard
const ZENGAPAY_API_KEY = process.env.ZENGAPAY_API_KEY;
const ZENGAPAY_CONSUMER_SECRET = process.env.ZENGAPAY_CONSUMER_SECRET;
const ZENGAPAY_MERCHANT_CODE = process.env.ZENGAPAY_MERCHANT_CODE;
const ZENGAPAY_BASE_URL = process.env.NODE_ENV === 'production' 
  ? 'https://api.zengapay.com/v1' 
  : 'https://sandbox.zengapay.com/v1';

// Generate unique transaction reference
const generateTransactionRef = () => {
  return `TX-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

// Payment initiation endpoint
app.post('/api/payments/initiate', async (req, res) => {
  try {
    const { method, amount, phoneNumber, admissionReference, studentName } = req.body;
    
    // Format phone number for Zengapay
    const formattedPhone = formatPhoneNumber(phoneNumber);
    
    // Generate transaction reference
    const transactionRef = generateTransactionRef();
    
    // Prepare Zengapay request payload
    const paymentData = {
      merchantCode: ZENGAPAY_MERCHANT_CODE,
      amount: amount.toString(),
      currency: "UGX",
      phoneNumber: formattedPhone,
      transactionReference: transactionRef,
      narration: `School Admission - ${studentName}`,
      callbackUrl: `${YOUR_BACKEND_URL}/api/payments/webhook`,
      metadata: {
        admissionReference: admissionReference,
        studentName: studentName,
        type: 'admission'
      }
    };
    
    // Generate signature (if required by Zengapay)
    const signature = generateSignature(paymentData, ZENGAPAY_CONSUMER_SECRET);
    
    // Make request to Zengapay API
    const response = await axios.post(
      `${ZENGAPAY_BASE_URL}/collections/request`,
      paymentData,
      {
        headers: {
          'Authorization': `Bearer ${ZENGAPAY_API_KEY}`,
          'Content-Type': 'application/json',
          'Signature': signature // if required
        }
      }
    );
    
    // Store transaction in database
    await db.transactions.create({
      transactionId: transactionRef,
      admissionReference: admissionReference,
      amount: amount,
      phoneNumber: formattedPhone,
      provider: 'zengapay',
      status: 'PENDING',
      providerResponse: response.data,
      createdAt: new Date()
    });
    
    res.json({
      success: true,
      transactionId: transactionRef,
      message: 'Payment initiated successfully',
      providerResponse: response.data
    });
    
  } catch (error) {
    console.error('Zengapay initiation error:', error.response?.data || error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to initiate payment',
      error: error.response?.data || error.message
    });
  }
});

// Payment status check endpoint
app.get('/api/payments/status/:transactionId', async (req, res) => {
  try {
    const { transactionId } = req.params;
    const { provider } = req.query;
    
    // First check our database
    const transaction = await db.transactions.findOne({
      where: { transactionId }
    });
    
    if (!transaction) {
      return res.status(404).json({ error: 'Transaction not found' });
    }
    
    // If still pending, check with Zengapay
    if (transaction.status === 'PENDING') {
      const response = await axios.get(
        `${ZENGAPAY_BASE_URL}/collections/verify/${transactionId}`,
        {
          headers: {
            'Authorization': `Bearer ${ZENGAPAY_API_KEY}`,
            'Content-Type': 'application/json'
          }
        }
      );
      
      // Update transaction status
      const zengaStatus = response.data.status;
      let mappedStatus = 'PENDING';
      
      if (zengaStatus === 'SUCCESSFUL' || zengaStatus === 'COMPLETED') {
        mappedStatus = 'completed';
      } else if (zengaStatus === 'FAILED' || zengaStatus === 'CANCELLED') {
        mappedStatus = 'failed';
      }
      
      await transaction.update({ status: mappedStatus });
    }
    
    res.json({
      transactionId: transaction.transactionId,
      paymentStatus: transaction.status,
      amount: transaction.amount,
      provider: transaction.provider
    });
    
  } catch (error) {
    console.error('Status check error:', error);
    res.status(500).json({
      error: 'Failed to check payment status'
    });
  }
});

// Zengapay webhook handler
app.post('/api/payments/webhook', async (req, res) => {
  try {
    const webhookData = req.body;
    
    // Verify webhook signature (important for security)
    const signature = req.headers['x-zenga-signature'];
    if (!verifyWebhookSignature(signature, webhookData)) {
      return res.status(400).send('Invalid signature');
    }
    
    const { transactionReference, status, amount } = webhookData;
    
    // Update transaction status
    await db.transactions.update(
      { status: status === 'SUCCESSFUL' ? 'completed' : 'failed' },
      { where: { transactionId: transactionReference } }
    );
    
    // If payment successful, update admission status
    if (status === 'SUCCESSFUL') {
      const transaction = await db.transactions.findOne({
        where: { transactionId: transactionReference }
      });
      
      if (transaction && transaction.admissionReference) {
        await db.admissions.update(
          { paymentStatus: 'PAID', status: 'SUBMITTED' },
          { where: { reference: transaction.admissionReference } }
        );
        
        // Send confirmation email/SMS
        await sendConfirmation(transaction.admissionReference);
      }
    }
    
    res.status(200).send('OK');
    
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).send('Webhook processing failed');
  }
});

// Helper functions
function formatPhoneNumber(phone) {
  // Convert to international format for Zengapay
  let cleaned = phone.replace(/\s/g, '');
  
  if (cleaned.startsWith('0')) {
    return `+256${cleaned.substring(1)}`;
  } else if (cleaned.startsWith('256')) {
    return `+${cleaned}`;
  } else if (!cleaned.startsWith('+')) {
    return `+${cleaned}`;
  }
  return cleaned;
}

function generateSignature(data, secret) {
  // Implementation based on Zengapay documentation
  const stringData = JSON.stringify(data);
  return crypto
    .createHmac('sha256', secret)
    .update(stringData)
    .digest('hex');
}