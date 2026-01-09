const express = require('express');
const cors = require('cors');
const axios = require('axios');
const mysql = require('mysql2/promise');
const os = require('os');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 3000;

// ========== GET LOCAL IP ADDRESSES ==========
function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  
  Object.keys(interfaces).forEach((ifname) => {
    interfaces[ifname].forEach((iface) => {
      // Skip internal and non-IPv4 addresses
      if (iface.internal !== false || iface.family !== 'IPv4') {
        return;
      }
      addresses.push(iface.address);
    });
  });
  
  return addresses;
}

const localIPs = getLocalIPs();
console.log('🌐 Detected local IP addresses:', localIPs);

// ========== CORS CONFIGURATION ==========
// For development, allow all origins
const corsOptions = {
  origin: '*', // Allow all origins for development
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-zenga-secret', 'Accept'],
  exposedHeaders: ['Content-Length', 'X-Request-Id'],
  maxAge: 86400,
};

console.log('🔐 CORS configured to allow all origins (development mode)');

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json());

// ========== DATABASE CONFIGURATION ==========
// Try multiple connection configurations
const dbConfigs = [
  // First try: Environment variables
  {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'smagok_db',
    port: process.env.DB_PORT || 3306,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  },
  // Second try: Localhost with default credentials
  {
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'smagok_db',
    port: 3306,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  },
  // Third try: Without password
  {
    host: 'localhost',
    user: 'root',
    password: null,
    database: 'smagok_db',
    port: 3306,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  }
];

let pool;
let dbConfigUsed;

// Try to create a database connection
async function createDatabaseConnection() {
  for (let i = 0; i < dbConfigs.length; i++) {
    const config = dbConfigs[i];
    console.log(`🔄 Trying database connection ${i + 1}:`, {
      host: config.host,
      user: config.user,
      database: config.database
    });
    
    try {
      const testPool = mysql.createPool(config);
      const connection = await testPool.getConnection();
      
      console.log(`✅ Database connection successful with config ${i + 1}`);
      connection.release();
      
      pool = testPool;
      dbConfigUsed = config;
      return true;
    } catch (error) {
      console.log(`❌ Database connection failed with config ${i + 1}:`, error.message);
    }
  }
  
  console.log('❌ All database connection attempts failed');
  return false;
}

// ========== DATABASE INITIALIZATION ==========
async function initializeDatabase() {
  if (!pool) {
    console.log('⚠️ No database connection available');
    return false;
  }

  try {
    console.log('🔄 Initializing database tables...');
    
    // Create database if it doesn't exist
    await pool.query(`CREATE DATABASE IF NOT EXISTS smagok_db`);
    await pool.query(`USE smagok_db`);
    
    await pool.query(`
      CREATE TABLE IF NOT EXISTS admissions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        admission_reference VARCHAR(100) UNIQUE NOT NULL,
        first_name VARCHAR(100) NOT NULL,
        other_names VARCHAR(200),
        sex VARCHAR(10),
        ple_uce_index_no VARCHAR(50),
        former_school VARCHAR(200),
        date_of_birth VARCHAR(20),
        place_of_birth VARCHAR(200),
        religion VARCHAR(100),
        nationality VARCHAR(100),
        home_district VARCHAR(100),
        parent_guardian_name VARCHAR(200) NOT NULL,
        parent_occupation VARCHAR(100),
        parent_phone_no VARCHAR(20) NOT NULL,
        parent_email VARCHAR(200),
        home_address TEXT,
        level VARCHAR(20),
        class_applied VARCHAR(50),
        most_recent_results TEXT,
        interests TEXT,
        health TEXT,
        amount DECIMAL(10,2) DEFAULT 150000.00,
        payment_status VARCHAR(20) DEFAULT 'PENDING',
        admission_status VARCHAR(20) DEFAULT 'PENDING',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS payment_transactions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        transaction_id VARCHAR(100) UNIQUE NOT NULL,
        admission_reference VARCHAR(100),
        amount DECIMAL(10,2) NOT NULL,
        payment_method VARCHAR(20),
        phone_number VARCHAR(20),
        status VARCHAR(20) DEFAULT 'PENDING',
        provider VARCHAR(20),
        student_name VARCHAR(200),
        parent_email VARCHAR(200),
        parent_name VARCHAR(200),
        zenga_response TEXT,
        zenga_webhook_data TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS webhook_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        transaction_id VARCHAR(100),
        payload TEXT,
        headers TEXT,
        status VARCHAR(20),
        processed BOOLEAN DEFAULT FALSE,
        error_message TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log('✅ Database tables initialized successfully');
    return true;
  } catch (error) {
    console.error('❌ Database initialization failed:', error.message);
    return false;
  }
}

// ========== ZENGAPAY CONFIGURATION ==========
const ZENGAPAY_BASE_URL = process.env.ZENGAPAY_BASE_URL || 'https://api.zengapay.com/v1';
const ZENGAPAY_API_KEY = process.env.ZENGAPAY_API_KEY;
const ZENGAPAY_WEBHOOK_SECRET = process.env.ZENGAPAY_WEBHOOK_SECRET || '';

// ========== ZENGAPAY API HELPER ==========
const zengapayRequest = async (method, endpoint, data = null) => {
  const url = `${ZENGAPAY_BASE_URL}${endpoint}`;
  const headers = {
    'Authorization': `Bearer ${ZENGAPAY_API_KEY}`,
    'Content-Type': 'application/json',
    'User-Agent': 'StMarysAdmission/1.0'
  };

  console.log('📤 ZENGAPAY Request:', { method, url, data: data ? '***' : 'none' });

  try {
    const response = await axios({
      method,
      url,
      headers,
      data,
      timeout: 30000
    });
    
    console.log('✅ ZENGAPAY Response:', {
      status: response.status,
      data: response.data
    });
    
    return response.data;
  } catch (error) {
    const errorDetails = {
      status: error.response?.status,
      data: error.response?.data,
      message: error.message
    };
    console.error('❌ ZENGAPAY Error:', errorDetails);
    throw new Error(JSON.stringify(errorDetails));
  }
};

// ========== WEBHOOK SECURITY MIDDLEWARE ==========
const validateWebhook = (req, res, next) => {
  const receivedSecret = req.headers['x-zenga-secret'] || req.headers['x-webhook-secret'];
  
  if (!ZENGAPAY_WEBHOOK_SECRET) {
    console.warn('⚠️ Webhook secret not configured. Running in unsecured mode.');
    return next();
  }
  
  if (!receivedSecret) {
    console.error('❌ Webhook rejected: No secret provided');
    return res.status(401).json({ error: 'Unauthorized - No secret provided' });
  }
  
  if (receivedSecret !== ZENGAPAY_WEBHOOK_SECRET) {
    console.error('❌ Webhook rejected: Secret mismatch');
    return res.status(401).json({ error: 'Unauthorized - Invalid secret' });
  }
  
  console.log('🔒 Webhook secret validated successfully');
  next();
};

// ========== API ROUTES ==========

// 1. Database status check
app.get('/api/db/status', async (req, res) => {
  try {
    if (!pool) {
      return res.json({
        success: false,
        message: 'No database connection',
        config: dbConfigUsed
      });
    }
    
    const [rows] = await pool.query('SELECT 1 as connected');
    
    res.json({
      success: true,
      message: 'Database connected',
      config: {
        host: dbConfigUsed.host,
        user: dbConfigUsed.user,
        database: dbConfigUsed.database,
        connected: rows[0].connected === 1
      }
    });
  } catch (error) {
    res.json({
      success: false,
      message: 'Database error',
      error: error.message
    });
  }
});

// 2. Submit Admission Form (with fallback to memory if DB fails)
const inMemoryAdmissions = new Map();
const inMemoryTransactions = new Map();

app.post('/api/admissions/submit', async (req, res) => {
  const admissionData = req.body;
  const admissionReference = admissionData.reference || `ADM-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  
  try {
    if (pool) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        
        const [result] = await connection.query(
          `INSERT INTO admissions (
            admission_reference, first_name, other_names, sex, ple_uce_index_no,
            former_school, date_of_birth, place_of_birth, religion, nationality,
            home_district, parent_guardian_name, parent_occupation, parent_phone_no,
            parent_email, home_address, level, class_applied, most_recent_results,
            interests, health, amount
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            admissionReference,
            admissionData.firstName || '',
            admissionData.otherNames || '',
            admissionData.sex || '',
            admissionData.pleUceIndexNo || '',
            admissionData.formerSchool || '',
            admissionData.dateOfBirth || '',
            admissionData.placeOfBirth || '',
            admissionData.religion || '',
            admissionData.nationality || 'Ugandan',
            admissionData.homeDistrict || '',
            admissionData.parentGuardianName || '',
            admissionData.parentOccupation || '',
            admissionData.parentPhoneNo || '',
            admissionData.parentEmail || '',
            admissionData.homeAddress || '',
            admissionData.level || '',
            admissionData.classApplied || '',
            admissionData.mostRecentResults || '',
            admissionData.interests || '',
            admissionData.health || '',
            admissionData.amount || 150000
          ]
        );

        await connection.commit();
        
        res.json({
          success: true,
          message: 'Admission submitted successfully (database)',
          reference: admissionReference,
          admissionId: result.insertId
        });
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    } else {
      // Fallback to in-memory storage
      inMemoryAdmissions.set(admissionReference, {
        ...admissionData,
        admission_reference: admissionReference,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      
      res.json({
        success: true,
        message: 'Admission submitted successfully (in-memory storage)',
        reference: admissionReference,
        warning: 'Database not available - data stored in memory only'
      });
    }
  } catch (error) {
    console.error('Admission submission error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to submit admission',
      error: error.message 
    });
  }
});

// 3. Initiate Mobile Money Payment
app.post('/api/payments/initiate', async (req, res) => {
  try {
    const { method, amount, phoneNumber, admissionReference, studentName, parentEmail, parentName } = req.body;

    if (!phoneNumber || !amount || !admissionReference) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: phoneNumber, amount, admissionReference'
      });
    }

    // Format phone for ZENGAPAY
    let formattedPhone = phoneNumber;
    if (phoneNumber.startsWith('0')) {
      formattedPhone = `256${phoneNumber.substring(1)}`;
    } else if (phoneNumber.startsWith('+256')) {
      formattedPhone = phoneNumber.substring(1);
    }

    // Map method to ZENGAPAY provider
    const providerMap = {
      'mtn': 'mobile_money_uganda_mtn',
      'airtel': 'mobile_money_uganda_airtel'
    };
    
    const zengaProvider = providerMap[method] || 'mobile_money_uganda_mtn';

    // Prepare payment request
    const paymentRequest = {
      msisdn: formattedPhone,
      amount: parseInt(amount),
      external_reference: admissionReference,
      narration: `Admission Fee for ${studentName || 'Student'}`,
      charge_customer: false,
      provider: zengaProvider
    };

    console.log('💸 Initiating payment:', paymentRequest);

    // Call ZENGAPAY API
    const zengaResponse = await zengapayRequest('POST', '/collections', paymentRequest);

    const transactionId = zengaResponse.transactionReference || zengaResponse.id || `txn_${Date.now()}`;
    
    // Store in database if available
    if (pool) {
      await pool.query(
        `INSERT INTO payment_transactions (
          transaction_id, admission_reference, amount, payment_method,
          phone_number, status, provider, student_name, parent_email, parent_name,
          zenga_response
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          transactionId,
          admissionReference,
          amount,
          method,
          phoneNumber,
          'PENDING',
          method,
          studentName || '',
          parentEmail || '',
          parentName || '',
          JSON.stringify(zengaResponse)
        ]
      );
    } else {
      // Store in memory
      inMemoryTransactions.set(transactionId, {
        transaction_id: transactionId,
        admission_reference: admissionReference,
        amount: amount,
        payment_method: method,
        phone_number: phoneNumber,
        status: 'PENDING',
        provider: method,
        student_name: studentName || '',
        parent_email: parentEmail || '',
        parent_name: parentName || '',
        zenga_response: zengaResponse,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
    }

    res.json({
      success: true,
      transactionId: transactionId,
      message: 'Payment initiated successfully',
      data: zengaResponse,
      nextStep: 'Wait for payment confirmation via webhook'
    });

  } catch (error) {
    console.error('Payment initiation error:', error);
    
    res.status(500).json({ 
      success: false, 
      message: 'Failed to initiate payment',
      error: typeof error === 'string' ? error : error.message,
      code: 'PAYMENT_INIT_FAILED'
    });
  }
});

// 4. Get Payment History
app.get('/api/payments/history/:admissionReference', async (req, res) => {
  try {
    const { admissionReference } = req.params;
    let transactions = [];
    
    if (pool) {
      const [dbTransactions] = await pool.query(
        `SELECT id, transaction_id, amount, status, provider, created_at, updated_at
         FROM payment_transactions 
         WHERE admission_reference = ? 
         ORDER BY created_at DESC`,
        [admissionReference]
      );
      transactions = dbTransactions;
    } else {
      // Get from in-memory storage
      for (const [key, value] of inMemoryTransactions) {
        if (value.admission_reference === admissionReference) {
          transactions.push({
            id: key,
            transaction_id: value.transaction_id,
            amount: value.amount,
            status: value.status,
            provider: value.provider,
            created_at: value.created_at,
            updated_at: value.updated_at
          });
        }
      }
      transactions.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    res.json({
      success: true,
      count: transactions.length,
      transactions: transactions,
      storage: pool ? 'database' : 'memory'
    });
  } catch (error) {
    console.error('History error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error fetching payment history' 
    });
  }
});

// ========== ZENGAPAY WEBHOOK ENDPOINT (MISSING!) ==========
app.post('/api/payments/callback', validateWebhook, async (req, res) => {
  try {
    const webhookData = req.body;
    console.log('🔄 Received ZengaPay webhook:', webhookData);
    
    // Log webhook for debugging
    if (pool) {
      await pool.query(
        `INSERT INTO webhook_logs (transaction_id, payload, headers, status) 
         VALUES (?, ?, ?, ?)`,
        [
          webhookData.transaction_id || webhookData.id,
          JSON.stringify(webhookData),
          JSON.stringify(req.headers),
          'RECEIVED'
        ]
      );
    }
    
    const transactionId = webhookData.transaction_id || webhookData.id || webhookData.transactionReference;
    
    if (!transactionId) {
      console.error('❌ Webhook missing transaction ID:', webhookData);
      return res.status(400).json({ error: 'Missing transaction ID' });
    }
    
    // Determine status from webhook
    let newStatus = 'PENDING';
    if (webhookData.status === 'SUCCESSFUL' || webhookData.status === 'successful') {
      newStatus = 'COMPLETED';
    } else if (webhookData.status === 'FAILED' || webhookData.status === 'failed') {
      newStatus = 'FAILED';
    } else if (webhookData.status === 'CANCELLED' || webhookData.status === 'cancelled') {
      newStatus = 'CANCELLED';
    }
    
    console.log(`🔄 Updating transaction ${transactionId} to ${newStatus}`);
    
    // Update transaction in database
    if (pool) {
      // Update transaction
      await pool.query(
        `UPDATE payment_transactions 
         SET status = ?, 
             zenga_webhook_data = ?,
             updated_at = NOW()
         WHERE transaction_id = ?`,
        [newStatus, JSON.stringify(webhookData), transactionId]
      );
      
      // If payment completed, update admission status
      if (newStatus === 'COMPLETED') {
        const [transactions] = await pool.query(
          'SELECT admission_reference FROM payment_transactions WHERE transaction_id = ?',
          [transactionId]
        );
        
        if (transactions.length > 0) {
          const admissionReference = transactions[0].admission_reference;
          await pool.query(
            `UPDATE admissions SET payment_status = 'PAID', updated_at = NOW() WHERE admission_reference = ?`,
            [admissionReference]
          );
          console.log(`✅ Admission ${admissionReference} marked as PAID`);
        }
      }
      
      // Mark webhook as processed
      await pool.query(
        `UPDATE webhook_logs SET processed = TRUE, status = ? WHERE transaction_id = ? ORDER BY id DESC LIMIT 1`,
        ['PROCESSED', transactionId]
      );
    } else {
      // Update in-memory transaction
      if (inMemoryTransactions.has(transactionId)) {
        const transaction = inMemoryTransactions.get(transactionId);
        transaction.status = newStatus;
        transaction.zenga_webhook_data = webhookData;
        transaction.updated_at = new Date().toISOString();
        inMemoryTransactions.set(transactionId, transaction);
        
        // Update admission if completed
        if (newStatus === 'COMPLETED' && inMemoryAdmissions.has(transaction.admission_reference)) {
          const admission = inMemoryAdmissions.get(transaction.admission_reference);
          admission.payment_status = 'PAID';
          admission.updated_at = new Date().toISOString();
          inMemoryAdmissions.set(transaction.admission_reference, admission);
        }
      }
    }
    
    console.log(`✅ Webhook processed for transaction ${transactionId}`);
    res.json({ success: true, message: 'Webhook processed' });
    
  } catch (error) {
    console.error('❌ Webhook processing error:', error);
    
    // Log error
    if (pool) {
      await pool.query(
        `INSERT INTO webhook_logs (transaction_id, payload, headers, status, error_message) 
         VALUES (?, ?, ?, ?, ?)`,
        [
          req.body?.transaction_id || req.body?.id,
          JSON.stringify(req.body),
          JSON.stringify(req.headers),
          'ERROR',
          error.message
        ]
      );
    }
    
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// ========== WEBHOOK DEBUGGING ENDPOINTS ==========
app.get('/api/payments/debug/:transactionId', async (req, res) => {
  try {
    const { transactionId } = req.params;
    
    console.log(`🔍 Debugging transaction: ${transactionId}`);
    
    // Check in database
    let transaction = null;
    let webhooks = [];
    
    if (pool) {
      const [transactions] = await pool.query(
        `SELECT * FROM payment_transactions WHERE transaction_id = ?`,
        [transactionId]
      );
      
      if (transactions.length === 0) {
        return res.json({
          success: false,
          message: 'Transaction not found in database',
          transactionId
        });
      }
      
      transaction = transactions[0];
      
      // Check if webhook was received
      const [webhookResults] = await pool.query(
        `SELECT * FROM webhook_logs WHERE transaction_id = ? ORDER BY created_at DESC`,
        [transactionId]
      );
      
      webhooks = webhookResults;
    } else {
      // Check in-memory
      if (!inMemoryTransactions.has(transactionId)) {
        return res.json({
          success: false,
          message: 'Transaction not found in memory',
          transactionId
        });
      }
      
      transaction = inMemoryTransactions.get(transactionId);
    }
    
    res.json({
      success: true,
      transaction: {
        id: transaction.id,
        transaction_id: transaction.transaction_id,
        status: transaction.status,
        amount: transaction.amount,
        provider: transaction.provider,
        created_at: transaction.created_at,
        updated_at: transaction.updated_at,
        zenga_response: transaction.zenga_response ? JSON.parse(transaction.zenga_response) : null,
        zenga_webhook_data: transaction.zenga_webhook_data ? JSON.parse(transaction.zenga_webhook_data) : null
      },
      webhooks: webhooks,
      webhook_count: webhooks.length,
      debug: {
        server_time: new Date().toISOString(),
        transaction_age_minutes: Math.round((new Date() - new Date(transaction.created_at)) / (1000 * 60))
      }
    });
    
  } catch (error) {
    console.error('Debug error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Debug error',
      error: error.message 
    });
  }
});

// ========== MANUAL STATUS UPDATE ENDPOINT ==========
app.post('/api/payments/manual-update', async (req, res) => {
  try {
    const { transactionId, status } = req.body;
    
    if (!transactionId || !status) {
      return res.status(400).json({
        success: false,
        message: 'Missing transactionId or status'
      });
    }
    
    console.log(`🔄 Manual update: ${transactionId} -> ${status}`);
    
    // Update transaction
    if (pool) {
      await pool.query(
        `UPDATE payment_transactions SET status = ?, updated_at = NOW() WHERE transaction_id = ?`,
        [status.toUpperCase(), transactionId]
      );
      
      // If completed, update admission
      if (status.toUpperCase() === 'COMPLETED') {
        const [transactions] = await pool.query(
          'SELECT admission_reference FROM payment_transactions WHERE transaction_id = ?',
          [transactionId]
        );
        
        if (transactions.length > 0) {
          const admissionReference = transactions[0].admission_reference;
          await pool.query(
            `UPDATE admissions SET payment_status = 'PAID', updated_at = NOW() WHERE admission_reference = ?`,
            [admissionReference]
          );
          console.log(`✅ Admission ${admissionReference} marked as PAID`);
        }
      }
    } else {
      // Update in-memory
      if (inMemoryTransactions.has(transactionId)) {
        const transaction = inMemoryTransactions.get(transactionId);
        transaction.status = status.toUpperCase();
        transaction.updated_at = new Date().toISOString();
        inMemoryTransactions.set(transactionId, transaction);
        
        if (status.toUpperCase() === 'COMPLETED' && inMemoryAdmissions.has(transaction.admission_reference)) {
          const admission = inMemoryAdmissions.get(transaction.admission_reference);
          admission.payment_status = 'PAID';
          admission.updated_at = new Date().toISOString();
          inMemoryAdmissions.set(transaction.admission_reference, admission);
        }
      }
    }
    
    res.json({
      success: true,
      message: `Transaction ${transactionId} updated to ${status}`,
      transactionId,
      newStatus: status
    });
    
  } catch (error) {
    console.error('Manual update error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Manual update failed',
      error: error.message 
    });
  }
});

// ========== SIMULATE ZENGAPAY WEBHOOK ==========
app.post('/api/payments/simulate-webhook', async (req, res) => {
  try {
    const { transactionId, status } = req.body;
    
    if (!transactionId || !status) {
      return res.status(400).json({
        success: false,
        message: 'Missing transactionId or status'
      });
    }
    
    // Create fake webhook data
    const fakeWebhook = {
      transaction_id: transactionId,
      status: status.toLowerCase(),
      amount: 150000,
      msisdn: '256712345678',
      external_reference: 'TEST-REF',
      timestamp: new Date().toISOString()
    };
    
    console.log(`🎭 Simulating webhook for ${transactionId}: ${status}`);
    
    let newStatus = 'PENDING';
    if (status.toLowerCase() === 'successful' || status.toLowerCase() === 'completed') {
      newStatus = 'COMPLETED';
    } else if (status.toLowerCase() === 'failed') {
      newStatus = 'FAILED';
    } else if (status.toLowerCase() === 'cancelled') {
      newStatus = 'CANCELLED';
    }
    
    // Update transaction
    if (pool) {
      await pool.query(
        `UPDATE payment_transactions 
         SET status = ?, 
             zenga_webhook_data = ?,
             updated_at = NOW()
         WHERE transaction_id = ?`,
        [newStatus, JSON.stringify(fakeWebhook), transactionId]
      );
      
      // If completed, update admission
      if (newStatus === 'COMPLETED') {
        const [transactions] = await pool.query(
          'SELECT admission_reference FROM payment_transactions WHERE transaction_id = ?',
          [transactionId]
        );
        
        if (transactions.length > 0) {
          const admissionReference = transactions[0].admission_reference;
          await pool.query(
            `UPDATE admissions SET payment_status = 'PAID', updated_at = NOW() WHERE admission_reference = ?`,
            [admissionReference]
          );
        }
      }
    } else {
      // Update in-memory
      if (inMemoryTransactions.has(transactionId)) {
        const transaction = inMemoryTransactions.get(transactionId);
        transaction.status = newStatus;
        transaction.zenga_webhook_data = fakeWebhook;
        transaction.updated_at = new Date().toISOString();
        inMemoryTransactions.set(transactionId, transaction);
        
        if (newStatus === 'COMPLETED' && inMemoryAdmissions.has(transaction.admission_reference)) {
          const admission = inMemoryAdmissions.get(transaction.admission_reference);
          admission.payment_status = 'PAID';
          admission.updated_at = new Date().toISOString();
          inMemoryAdmissions.set(transaction.admission_reference, admission);
        }
      }
    }
    
    res.json({
      success: true,
      message: `Webhook simulated for ${transactionId}`,
      transactionId,
      simulatedStatus: newStatus,
      webhookData: fakeWebhook
    });
    
  } catch (error) {
    console.error('Simulate webhook error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Webhook simulation failed',
      error: error.message 
    });
  }
});

// 5. Health Check
app.get('/health', async (req, res) => {
  try {
    let admissionsCount = 0;
    let transactionsCount = 0;
    let pendingPayments = 0;
    
    if (pool) {
      const [[{admissionsCount: dbAdmissionsCount}]] = await pool.query('SELECT COUNT(*) as admissionsCount FROM admissions');
      const [[{transactionsCount: dbTransactionsCount}]] = await pool.query('SELECT COUNT(*) as transactionsCount FROM payment_transactions');
      const [[{pendingPayments: dbPendingPayments}]] = await pool.query('SELECT COUNT(*) as pendingPayments FROM payment_transactions WHERE status = "PENDING"');
      
      admissionsCount = dbAdmissionsCount;
      transactionsCount = dbTransactionsCount;
      pendingPayments = dbPendingPayments;
    } else {
      admissionsCount = inMemoryAdmissions.size;
      transactionsCount = inMemoryTransactions.size;
      pendingPayments = Array.from(inMemoryTransactions.values()).filter(t => t.status === 'PENDING').length;
    }
    
    res.json({ 
      status: 'OK', 
      service: 'St. Mary\'s School Admission API',
      version: '3.0.0',
      database: {
        connected: !!pool,
        type: pool ? 'MySQL' : 'In-memory',
        admissionsCount,
        transactionsCount,
        pendingPayments
      },
      zengapay: {
        configured: !!ZENGAPAY_API_KEY,
        baseUrl: ZENGAPAY_BASE_URL,
        webhookSecret: !!ZENGAPAY_WEBHOOK_SECRET ? 'Configured' : 'Not configured'
      },
      server: {
        port,
        localIPs,
        environment: process.env.NODE_ENV || 'development',
        uptime: process.uptime(),
        nodeVersion: process.version
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.json({ 
      status: 'PARTIAL', 
      message: 'Server running with limited functionality',
      error: error.message 
    });
  }
});

// 6. Test Endpoint
app.get('/api/test', (req, res) => {
  res.json({
    success: true,
    message: 'Server is working!',
    timestamp: new Date().toISOString(),
    localIPs: localIPs,
    serverUrl: `http://${localIPs[0] || 'localhost'}:${port}`,
    endpoints: {
      health: '/health',
      submitAdmission: '/api/admissions/submit (POST)',
      initiatePayment: '/api/payments/initiate (POST)',
      paymentHistory: '/api/payments/history/:reference (GET)',
      databaseStatus: '/api/db/status (GET)',
      webhookCallback: '/api/payments/callback (POST)',
      debugTransaction: '/api/payments/debug/:transactionId (GET)',
      manualUpdate: '/api/payments/manual-update (POST)',
      simulateWebhook: '/api/payments/simulate-webhook (POST)'
    }
  });
});

// 7. Simple admission endpoint for testing
app.post('/api/admissions/simple', (req, res) => {
  const admissionData = req.body;
  const admissionReference = `TEST-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  
  // Store in memory
  inMemoryAdmissions.set(admissionReference, {
    ...admissionData,
    admission_reference: admissionReference,
    created_at: new Date().toISOString()
  });
  
  res.json({
    success: true,
    message: 'Test admission created successfully',
    reference: admissionReference,
    data: admissionData
  });
});

// ========== START SERVER ==========
async function startServer() {
  console.log(`
=======================================
🔄 Starting St. Mary's Admission Server
=======================================`);

  // Try to connect to database
  const dbConnected = await createDatabaseConnection();
  
  if (dbConnected) {
    await initializeDatabase();
  } else {
    console.log('⚠️ Running in in-memory mode (no database)');
    console.log('💡 Create MySQL database with:');
    console.log('   mysql> CREATE DATABASE smagok_db;');
    console.log('   mysql> CREATE USER "root"@"localhost" IDENTIFIED BY "";');
    console.log('   mysql> GRANT ALL PRIVILEGES ON smagok_db.* TO "root"@"localhost";');
    console.log('   mysql> FLUSH PRIVILEGES;');
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`
=======================================
🚀 Server started successfully!
=======================================
📡 Server URLs:`);
    
    if (localIPs.length > 0) {
      localIPs.forEach(ip => {
        console.log(`   • http://${ip}:${port}`);
      });
    }
    
    console.log(`   • http://localhost:${port}
   • http://127.0.0.1:${port}
   
📱 Use one of these URLs in your React Native app:
   ${localIPs.length > 0 ? `http://${localIPs[0]}:${port}` : `http://localhost:${port}`}
=======================================
🔧 API Endpoints:
   Health Check: /health
   Test: /api/test
   Database Status: /api/db/status
   Submit Admission: /api/admissions/submit (POST)
   Simple Test Admission: /api/admissions/simple (POST)
   Initiate Payment: /api/payments/initiate (POST)
   Payment History: /api/payments/history/:ref (GET)
   Webhook Callback: /api/payments/callback (POST)  ← NEW!
   Debug Transaction: /api/payments/debug/:txnId (GET) ← NEW!
   Manual Update: /api/payments/manual-update (POST) ← NEW!
   Simulate Webhook: /api/payments/simulate-webhook (POST) ← NEW!
=======================================
📊 Database: ${dbConnected ? 'Connected ✅' : 'Not Connected ❌'}
${dbConnected ? `   Host: ${dbConfigUsed.host}` : '   Using in-memory storage'}
   Mode: ${dbConnected ? 'MySQL Database' : 'In-memory (for testing)'}
=======================================
📞 ZENGAPAY Base URL: ${ZENGAPAY_BASE_URL}
🔑 API Key configured: ${ZENGAPAY_API_KEY ? 'Yes ✅' : 'No ❌'}
🔒 Webhook Secret: ${ZENGAPAY_WEBHOOK_SECRET ? 'Configured ✅' : 'Not configured ❌'}
🌐 Environment: ${process.env.NODE_ENV || 'development'}
=======================================
    `);
  });
}

startServer().catch(error => {
  console.error('Failed to start server:', error);
  process.exit(1);
});