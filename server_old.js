const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 8080; // Changed to 8080 for Cloud Run

// Database connection pool
const createPool = () => {
  // Use Cloud SQL socket connection or TCP based on environment
  const connectionConfig = process.env.DB_SOCKET_PATH ? {
    socketPath: process.env.DB_SOCKET_PATH,
  } : {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 3306,
  };

  return mysql.createPool({
    ...connectionConfig,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    connectionLimit: 10,
    acquireTimeout: 60000,
    timeout: 60000,
  });
};

let pool;

// Initialize database connection
async function initializeDatabase() {
  try {
    pool = createPool();
    
    // Test connection
    await pool.execute('SELECT 1');
    console.log('✅ Database connected successfully');

    // Create parents table if it doesn't exist
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS parents (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_id VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        phone_number VARCHAR(20),
        email VARCHAR(100),
        password VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Insert sample data for testing if table is empty
    const [rows] = await pool.execute('SELECT COUNT(*) as count FROM parents');
    if (rows[0].count === 0) {
      await pool.execute(`
        INSERT INTO parents (student_id, name, phone_number, email, password) VALUES
        ('STD001', 'John Parent', '+256700000001', 'john.parent@email.com', 'password123'),
        ('STD002', 'Mary Guardian', '+256700000002', 'mary.guardian@email.com', 'password123')
      `);
      console.log('✅ Sample parent data inserted');
    }

    console.log('✅ Database tables initialized successfully');
    return true;
  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    return false;
  }
}

// Middleware
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Serve uploaded files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ==================== API ROUTES ====================

// Root endpoint - Simple test
app.get('/', (req, res) => {
  res.json({ 
    message: 'SMAGOK Backend API is running!',
    timestamp: new Date().toISOString(),
    endpoints: {
      health: '/api/health',
      test: '/api/test',
      parentLogin: 'POST /api/parents/login',
      parentProfile: 'GET /api/parents/:id'
    }
  });
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    await pool.execute('SELECT 1');
    res.json({ 
      status: 'OK', 
      message: 'SMAGOK Backend is running',
      database: 'Connected',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Health check failed:', error);
    res.status(500).json({ 
      status: 'ERROR', 
      message: 'Database connection failed',
      error: error.message 
    });
  }
});

// Simple test endpoint
app.get('/api/test', (req, res) => {
  res.json({ 
    message: 'API test endpoint is working!',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// Parent login endpoint
app.post('/api/parents/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    console.log('Login attempt for username:', username);

    // Input validation
    if (!username || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Username and password are required' 
      });
    }

    // Query database for parent
    const [users] = await pool.execute(
      `SELECT id, name, student_id, phone_number, email FROM parents 
       WHERE (student_id = ? OR phone_number = ? OR email = ?) 
       AND password = ?`,
      [username, username, username, password]
    );

    if (users.length === 0) {
      console.log('Login failed: Invalid credentials for username:', username);
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid username or password' 
      });
    }

    const user = users[0];
    console.log('Login successful for user:', user.name);

    // Return success response
    res.json({
      success: true,
      message: 'Login successful',
      user: user
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Get parent profile endpoint
app.get('/api/parents/:id', async (req, res) => {
  try {
    const parentId = req.params.id;

    const [parents] = await pool.execute(
      'SELECT id, name, student_id, phone_number, email, created_at FROM parents WHERE id = ?',
      [parentId]
    );

    if (parents.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: 'Parent not found' 
      });
    }

    res.json({
      success: true,
      parent: parents[0]
    });

  } catch (error) {
    console.error('Get parent error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error' 
    });
  }
});

// Get all parents (for testing)
app.get('/api/parents', async (req, res) => {
  try {
    const [parents] = await pool.execute(
      'SELECT id, name, student_id, phone_number, email, created_at FROM parents'
    );

    res.json({
      success: true,
      parents: parents
    });

  } catch (error) {
    console.error('Get parents error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error' 
    });
  }
});

// 404 handler for undefined API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found',
    path: req.originalUrl
  });
});

// Global error handler
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({
    success: false,
    message: 'Internal server error',
    error: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
  });
});

// Start server
async function startServer() {
  try {
    const dbInitialized = await initializeDatabase();
    
    if (!dbInitialized) {
      console.error('❌ Failed to initialize database. Server will not start.');
      process.exit(1);
    }

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`🚀 Server running on port ${PORT}`);
      console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🔗 Base URL: http://localhost:${PORT}`);
      console.log(`🔗 Health check: http://localhost:${PORT}/api/health`);
      console.log(`🔗 Test endpoint: http://localhost:${PORT}/api/test`);
      console.log(`👥 Parent login: POST http://localhost:${PORT}/api/parents/login`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('Shutting down gracefully...');
  if (pool) {
    await pool.end();
  }
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('Received SIGTERM, shutting down gracefully...');
  if (pool) {
    await pool.end();
  }
  process.exit(0);
});

// Start the server
startServer();

module.exports = app;