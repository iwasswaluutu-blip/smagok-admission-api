const axios = require('axios');

const testPayment = async () => {
  try {
    const paymentData = {
      method: 'mtn',
      amount: 1000, // Test with small amount
      phoneNumber: '256712345678', // MTN test number
      admissionReference: 'TEST-' + Date.now(),
      studentName: 'Test Student'
    };

    const response = await axios.post('http://localhost:3000/api/payments/initiate', paymentData);
    console.log('Payment test result:', response.data);
  } catch (error) {
    console.error('Payment test failed:', error.response?.data);
  }
};

testPayment();