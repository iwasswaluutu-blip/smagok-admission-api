require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Supabase Client
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

console.log('✅ Connected to Supabase');

// ZengaPay Helper
const zengapayRequest = async (method, endpoint, data = null) => {
  const url = `${process.env.ZENGAPAY_BASE_URL || 'https://api.zengapay.com/v1'}${endpoint}`;
  const headers = {
    'Authorization': `Bearer ${process.env.ZENGAPAY_API_KEY}`,
    'Content-Type': 'application/json'
  };

  try {
    const response = await axios({ method, url, headers, data, timeout: 30000 });
    return response.data;
  } catch (error) {
    console.error('ZengaPay Error:', error.response?.data || error.message);
    throw error;
  }
};

// ========== API ENDPOINTS ==========

// Health Check
app.get('/health', async (req, res) => {
  try {
    const { data, error } = await supabase.from('settings').select('*').limit(1);
    
    if (error) throw error;
    
    res.json({
      success: true,
      message: 'API is healthy',
      database: 'Supabase PostgreSQL',
      tables: ['admissions', 'payments', 'webhook_logs', 'settings'],
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get Settings (Public)
app.get('/api/settings', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('settings')
      .select('*');
    
    if (error) throw error;
    
    res.json({
      success: true,
      settings: data.reduce((acc, setting) => {
        acc[setting.setting_key] = setting.setting_value;
        return acc;
      }, {})
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Submit Admission
app.post('/api/admissions/submit', async (req, res) => {
  try {
    const admissionData = req.body;
    
    // Validate required fields
    const requiredFields = ['studentFullName', 'unebIndexNo', 'classApplied', 'parentGuardianName', 'parentPhoneNo', 'grades', 'sex'];
    for (const field of requiredFields) {
      if (!admissionData[field]) {
        return res.status(400).json({
          success: false,
          message: `Missing required field: ${field}`
        });
      }
    }
    
    // Generate unique reference
    const reference = `ADM-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;
    
    // Insert admission
    const { data, error } = await supabase
      .from('admissions')
      .insert({
        reference: reference,
        student_full_name: admissionData.studentFullName,
        uneb_index_no: admissionData.unebIndexNo,
        class_applied: admissionData.classApplied,
        date_of_birth: admissionData.dateOfBirth,
        religion: admissionData.religion,
        home_district: admissionData.homeDistrict,
        nationality: admissionData.nationality || 'Ugandan',
        sex: admissionData.sex,
        previous_school: admissionData.previousSchool,
        student_email: admissionData.studentEmail,
        student_phone: admissionData.studentPhoneNo,
        parent_guardian_name: admissionData.parentGuardianName,
        parent_occupation: admissionData.parentOccupation,
        parent_phone: admissionData.parentPhoneNo,
        parent_email: admissionData.parentEmail,
        home_address: admissionData.homeAddress,
        grades: admissionData.grades,
        amount: admissionData.amount || 150000,
        status: 'PENDING',
        payment_status: 'PENDING'
      })
      .select()
      .single();

    if (error) throw error;

    res.json({
      success: true,
      message: 'Admission submitted successfully',
      reference: reference,
      admissionId: data.id,
      nextStep: 'Proceed to payment'
    });

  } catch (error) {
    console.error('Admission error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit admission',
      error: error.message
    });
  }
});

// Initiate Payment
app.post('/api/payments/initiate', async (req, res) => {
  try {
    const { method, phoneNumber, amount, admissionReference, studentName, parentName } = req.body;

    // Validate
    if (!phoneNumber || !amount || !admissionReference) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: phoneNumber, amount, admissionReference'
      });
    }

    // Check if admission exists
    const { data: admission, error: admissionError } = await supabase
      .from('admissions')
      .select('reference, student_full_name')
      .eq('reference', admissionReference)
      .single();

    if (admissionError || !admission) {
      return res.status(404).json({
        success: false,
        message: 'Admission not found'
      });
    }

    // Format phone for ZengaPay
    let formattedPhone = phoneNumber.replace(/\s/g, '');
    if (formattedPhone.startsWith('0')) {
      formattedPhone = `256${formattedPhone.substring(1)}`;
    } else if (formattedPhone.startsWith('+256')) {
      formattedPhone = formattedPhone.substring(1);
    }

    // Prepare ZengaPay request
    const paymentRequest = {
      msisdn: formattedPhone,
      amount: parseInt(amount),
      external_reference: admissionReference,
      narration: `SMAGOK Admission - ${studentName || admission.student_full_name}`,
      provider: method === 'mtn' ? 'mobile_money_uganda_mtn' : 'mobile_money_uganda_airtel',
      charge_customer: false
    };

    console.log('Initiating payment:', paymentRequest);

    // Call ZengaPay
    const zengaResponse = await zengapayRequest('POST', '/collections', paymentRequest);
    
    const transactionId = zengaResponse.transactionReference || zengaResponse.id || `zenga_${Date.now()}`;

    // Save payment to Supabase
    const { data: payment, error: paymentError } = await supabase
      .from('payments')
      .insert({
        transaction_id: transactionId,
        admission_reference: admissionReference,
        amount: amount,
        provider: method,
        phone_number: phoneNumber,
        student_name: studentName || admission.student_full_name,
        parent_name: parentName,
        zenga_response: zengaResponse,
        status: 'PENDING'
      })
      .select()
      .single();

    if (paymentError) throw paymentError;

    res.json({
      success: true,
      transactionId: transactionId,
      message: 'Payment initiated successfully',
      providerResponse: zengaResponse,
      instructions: 'Check your phone for payment prompt'
    });

  } catch (error) {
    console.error('Payment initiation error:', error);
    
    let userMessage = 'Payment initiation failed';
    if (error.response?.data?.message) {
      userMessage = error.response.data.message;
    } else if (error.message.includes('timeout')) {
      userMessage = 'Payment service timeout. Please try again.';
    }

    res.status(500).json({
      success: false,
      message: userMessage,
      error: error.message
    });
  }
});

// Get Payment History
app.get('/api/payments/history/:reference', async (req, res) => {
  try {
    const { reference } = req.params;
    
    const { data, error } = await supabase
      .from('payments')
      .select('*')
      .eq('admission_reference', reference)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({
      success: true,
      count: data.length,
      transactions: data
    });

  } catch (error) {
    console.error('History error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch payment history'
    });
  }
});

// Check Payment Status
app.get('/api/payments/status/:transactionId', async (req, res) => {
  try {
    const { transactionId } = req.params;
    
    const { data, error } = await supabase
      .from('payments')
      .select('*')
      .eq('transaction_id', transactionId)
      .single();

    if (error) throw error;

    res.json({
      success: true,
      transaction: data
    });

  } catch (error) {
    console.error('Status check error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check payment status'
    });
  }
});

// ZengaPay Webhook
app.post('/api/payments/webhook', async (req, res) => {
  try {
    const webhookData = req.body;
    console.log('📨 Received webhook:', webhookData);

    const transactionId = webhookData.transaction_id || webhookData.id;

    // Log webhook
    const { error: logError } = await supabase
      .from('webhook_logs')
      .insert({
        transaction_id: transactionId,
        webhook_type: 'zengapay',
        payload: webhookData,
        headers: req.headers,
        status: 'RECEIVED'
      });

    if (logError) console.error('Webhook log error:', logError);

    // Determine status
    let newStatus = 'PENDING';
    if (webhookData.status === 'SUCCESSFUL' || webhookData.status === 'successful') {
      newStatus = 'COMPLETED';
    } else if (webhookData.status === 'FAILED' || webhookData.status === 'failed') {
      newStatus = 'FAILED';
    } else if (webhookData.status === 'CANCELLED' || webhookData.status === 'cancelled') {
      newStatus = 'CANCELLED';
    }

    // Update payment
    const { data: payment, error: updateError } = await supabase
      .from('payments')
      .update({
        status: newStatus,
        callback_data: webhookData,
        completed_at: newStatus === 'COMPLETED' ? new Date().toISOString() : null,
        updated_at: new Date().toISOString()
      })
      .eq('transaction_id', transactionId)
      .select()
      .single();

    if (updateError) {
      console.error('Payment update error:', updateError);
      return res.status(500).json({ success: false, error: updateError.message });
    }

    // Update admission if payment completed
    if (newStatus === 'COMPLETED' && payment) {
      const { error: admissionError } = await supabase
        .from('admissions')
        .update({
          payment_status: 'PAID',
          updated_at: new Date().toISOString()
        })
        .eq('reference', payment.admission_reference);

      if (admissionError) {
        console.error('Admission update error:', admissionError);
      } else {
        console.log(`✅ Admission ${payment.admission_reference} marked as PAID`);
      }
    }

    res.json({ success: true, message: 'Webhook processed' });

  } catch (error) {
    console.error('Webhook processing error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get Admission Status
app.get('/api/admissions/:reference', async (req, res) => {
  try {
    const { reference } = req.params;
    
    // Get admission
    const { data: admission, error: admissionError } = await supabase
      .from('admissions')
      .select('*')
      .eq('reference', reference)
      .single();

    if (admissionError || !admission) {
      return res.status(404).json({
        success: false,
        message: 'Admission not found'
      });
    }

    // Get payments
    const { data: payments, error: paymentsError } = await supabase
      .from('payments')
      .select('*')
      .eq('admission_reference', reference)
      .order('created_at', { ascending: false });

    if (paymentsError) throw paymentsError;

    res.json({
      success: true,
      admission: admission,
      payments: payments || []
    });

  } catch (error) {
    console.error('Admission status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch admission status'
    });
  }
});

// Search admissions by phone
app.get('/api/admissions/search/by-phone/:phone', async (req, res) => {
  try {
    const { phone } = req.params;
    
    const { data, error } = await supabase
      .from('admissions')
      .select('*')
      .eq('parent_phone', phone)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({
      success: true,
      count: data.length,
      admissions: data
    });

  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to search admissions'
    });
  }
});

// ========== ADMIN ENDPOINTS (Protected) ==========

// Get all admissions (admin only)
app.get('/api/admin/admissions', async (req, res) => {
  try {
    // Simple auth check (you should implement proper JWT auth)
    const authHeader = req.headers.authorization;
    if (!authHeader || authHeader !== `Bearer ${process.env.ADMIN_SECRET}`) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const { data, error } = await supabase
      .from('admissions')
      .select('*, payments(*)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;

    res.json({
      success: true,
      count: data.length,
      admissions: data
    });

  } catch (error) {
    console.error('Admin error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch admissions'
    });
  }
});

// Start Server
app.listen(PORT, () => {
  console.log(`
🚀 SMAGOK Admission API Server
================================
✅ Port: ${PORT}
✅ Database: Supabase PostgreSQL
✅ API URL: http://localhost:${PORT}
✅ Health Check: http://localhost:${PORT}/health
✅ Ready for React Native app!
================================
  `);
});