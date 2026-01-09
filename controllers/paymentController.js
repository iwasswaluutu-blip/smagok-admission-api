const axios = require('axios');

// MTN Mobile Money Configuration
const MTN_CONFIG = {
  sandbox: {
    baseURL: 'https://sandbox.momodeveloper.mtn.com',
    consumerKey: process.env.P0umG95TaiCxTbG9cG9ZZBhAz9wf03R0,
    consumerSecret: process.env.FQ5HAXmWGLcpwrmu,
    currency: 'UGX',
    environment: 'sandbox'
  },
  production: {
    baseURL: 'https://momodeveloper.mtn.com',
    consumerKey: process.env.P0umG95TaiCxTbG9cG9ZZBhAz9wf03R0,
    consumerSecret: process.env.FQ5HAXmWGLcpwrmu,
    currency: 'UGX',
    environment: 'production'
  }
};

const getMTNConfig = () => {
  return process.env.NODE_ENV === 'production' 
    ? MTN_CONFIG.production 
    : MTN_CONFIG.sandbox;
};

class PaymentController {
  async getMTNOAuthToken() {
    try {
      const config = getMTNConfig();
      
      const authString = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString('base64');
      
      const response = await axios.post(
        `${config.baseURL}/collection/token/`,
        {},
        {
          headers: {
            'Authorization': `Basic ${authString}`,
            'Ocp-Apim-Subscription-Key': config.consumerKey,
            'Content-Type': 'application/json'
          }
        }
      );
      
      return response.data.access_token;
    } catch (error) {
      console.error('MTN OAuth Token Error:', error.response?.data);
      throw new Error(`MTN Authentication Failed: ${error.response?.data?.message || 'Unknown error'}`);
    }
  }

  async initiateMTNPayment(paymentData) {
    try {
      const config = getMTNConfig();
      const accessToken = await this.getMTNOAuthToken();
      
      // Format phone number (remove + and any spaces)
      const formattedPhone = paymentData.phoneNumber.replace(/\s|\+/g, '');
      
      const requestBody = {
        amount: paymentData.amount.toString(),
        currency: config.currency,
        externalId: paymentData.admissionReference,
        payer: {
          partyIdType: 'MSISDN',
          partyId: formattedPhone
        },
        payerMessage: `School Admission - ${paymentData.studentName?.substring(0, 30)}`,
        payeeNote: `Admission fee - ${paymentData.studentName?.substring(0, 30)}`
      };

      console.log('Initiating MTN Payment:', {
        reference: paymentData.admissionReference,
        amount: paymentData.amount,
        phone: formattedPhone
      });

      const response = await axios.post(
        `${config.baseURL}/collection/v1_0/requesttopay`,
        requestBody,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Ocp-Apim-Subscription-Key': config.consumerKey,
            'X-Reference-Id': paymentData.admissionReference,
            'X-Target-Environment': config.environment,
            'Content-Type': 'application/json'
          },
          timeout: 30000
        }
      );

      // MTN typically returns 202 Accepted for successful initiation
      return {
        success: true,
        transactionId: paymentData.admissionReference,
        message: 'Payment request sent to MTN Mobile Money. Please check your phone to approve.',
        provider: 'mtn'
      };
      
    } catch (error) {
      console.error('MTN Payment Initiation Error:', {
        status: error.response?.status,
        data: error.response?.data,
        message: error.message
      });

      let userMessage = 'MTN payment initiation failed';
      
      if (error.response?.data) {
        const mtnError = error.response.data;
        
        if (mtnError.code === 'PAYER_NOT_FOUND') {
          userMessage = 'Phone number not registered with MTN Mobile Money';
        } else if (mtnError.code === 'NOT_ENOUGH_FUNDS') {
          userMessage = 'Insufficient funds in your Mobile Money account';
        } else if (mtnError.code === 'PAYER_LIMIT_REACHED') {
          userMessage = 'Transaction limit exceeded for your account';
        } else {
          userMessage = mtnError.message || userMessage;
        }
      }

      return {
        success: false,
        message: userMessage,
        error: error.response?.data
      };
    }
  }

  async checkMTNPaymentStatus(transactionId) {
    try {
      const config = getMTNConfig();
      const accessToken = await this.getMTNOAuthToken();
      
      const response = await axios.get(
        `${config.baseURL}/collection/v1_0/requesttopay/${transactionId}`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Ocp-Apim-Subscription-Key': config.consumerKey,
            'X-Target-Environment': config.environment
          }
        }
      );

      const status = response.data.status;
      
      const statusMap = {
        'PENDING': 'pending',
        'SUCCESSFUL': 'completed',
        'FAILED': 'failed'
      };

      return {
        transactionId,
        paymentStatus: statusMap[status] || status,
        provider: 'mtn',
        rawStatus: status
      };
      
    } catch (error) {
      console.error('MTN Status Check Error:', error.response?.data);
      
      if (error.response?.status === 404) {
        return {
          transactionId,
          paymentStatus: 'processing',
          provider: 'mtn',
          message: 'Transaction still processing'
        };
      }
      
      throw new Error(`Failed to check MTN payment status: ${error.message}`);
    }
  }
}

module.exports = new PaymentController();