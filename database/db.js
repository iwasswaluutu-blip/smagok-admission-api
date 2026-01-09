const mysql = require('mysql2/promise');
require('dotenv').config();

class Database {
  constructor() {
    this.pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME || 'school_app_db',
      waitForConnections: true,
      connectionLimit: process.env.DB_CONNECTION_LIMIT || 10,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 0,
      dateStrings: true, // Return dates as strings
      timezone: '+00:00', // UTC
    });

    this.initialize();
  }

  async initialize() {
    try {
      // Test connection
      const connection = await this.pool.getConnection();
      console.log('✅ MySQL Database Connected Successfully');
      connection.release();
      
      // Run migrations
      await this.runMigrations();
    } catch (error) {
      console.error('❌ MySQL Connection Error:', error.message);
      process.exit(1);
    }
  }

  async runMigrations() {
    const connection = await this.pool.getConnection();
    
    try {
      await connection.beginTransaction();

      // Create tables
      await connection.execute(`
        CREATE TABLE IF NOT EXISTS admissions (
          id INT PRIMARY KEY AUTO_INCREMENT,
          reference VARCHAR(50) UNIQUE NOT NULL,
          student_name VARCHAR(255) NOT NULL,
          date_of_birth VARCHAR(20) NOT NULL,
          gender ENUM('Male', 'Female', 'Other') NOT NULL,
          previous_school VARCHAR(255),
          grade_applying_for VARCHAR(50) NOT NULL,
          parent_name VARCHAR(255) NOT NULL,
          parent_email VARCHAR(255) NOT NULL,
          parent_phone VARCHAR(20) NOT NULL,
          address TEXT,
          emergency_contact VARCHAR(20),
          amount DECIMAL(10, 2) DEFAULT 150000.00,
          currency VARCHAR(3) DEFAULT 'UGX',
          status ENUM('PENDING', 'SUBMITTED', 'PAID', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CANCELLED') DEFAULT 'PENDING',
          payment_status ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REFUNDED') DEFAULT 'PENDING',
          payment_transaction_id VARCHAR(100),
          submitted_at TIMESTAMP NULL,
          paid_at TIMESTAMP NULL,
          reviewed_at TIMESTAMP NULL,
          notes TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_reference (reference),
          INDEX idx_parent_phone (parent_phone),
          INDEX idx_status (status),
          INDEX idx_payment_status (payment_status),
          INDEX idx_created_at (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.execute(`
        CREATE TABLE IF NOT EXISTS payments (
          id INT PRIMARY KEY AUTO_INCREMENT,
          transaction_id VARCHAR(100) UNIQUE NOT NULL,
          reference VARCHAR(100) NOT NULL,
          admission_reference VARCHAR(50) NOT NULL,
          amount DECIMAL(10, 2) NOT NULL,
          currency VARCHAR(3) DEFAULT 'UGX',
          phone_number VARCHAR(20) NOT NULL,
          provider ENUM('mtn', 'airtel', 'other') NOT NULL,
          status ENUM('PENDING', 'PROCESSING', 'SUCCESSFUL', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED') DEFAULT 'PENDING',
          zenga_status VARCHAR(50) DEFAULT 'PENDING',
          provider_request JSON,
          provider_response JSON,
          callback_data JSON,
          metadata JSON,
          initiated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          completed_at TIMESTAMP NULL,
          expires_at TIMESTAMP NULL,
          webhook_received BOOLEAN DEFAULT FALSE,
          webhook_received_at TIMESTAMP NULL,
          error_message TEXT,
          error_code VARCHAR(50),
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_transaction_id (transaction_id),
          INDEX idx_admission_reference (admission_reference),
          INDEX idx_status (status),
          INDEX idx_phone_number (phone_number),
          INDEX idx_created_at (created_at),
          INDEX idx_expires_at (expires_at),
          FOREIGN KEY (admission_reference) REFERENCES admissions(reference) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.execute(`
        CREATE TABLE IF NOT EXISTS users (
          id INT PRIMARY KEY AUTO_INCREMENT,
          name VARCHAR(255) NOT NULL,
          email VARCHAR(255) UNIQUE NOT NULL,
          phone VARCHAR(20) NOT NULL,
          role ENUM('PARENT', 'ADMIN', 'SUPER_ADMIN') DEFAULT 'PARENT',
          password_hash VARCHAR(255) NOT NULL,
          is_active BOOLEAN DEFAULT TRUE,
          last_login TIMESTAMP NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_email (email),
          INDEX idx_phone (phone),
          INDEX idx_role (role)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.execute(`
        CREATE TABLE IF NOT EXISTS payment_logs (
          id INT PRIMARY KEY AUTO_INCREMENT,
          transaction_id VARCHAR(100),
          admission_reference VARCHAR(50),
          action VARCHAR(100) NOT NULL,
          details JSON,
          ip_address VARCHAR(45),
          user_agent TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_transaction_id (transaction_id),
          INDEX idx_created_at (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.commit();
      console.log('✅ Database tables created/verified');
      
    } catch (error) {
      await connection.rollback();
      console.error('❌ Migration error:', error);
      throw error;
    } finally {
      connection.release();
    }
  }

  async query(sql, params = []) {
    try {
      const [rows] = await this.pool.execute(sql, params);
      return rows;
    } catch (error) {
      console.error('Database query error:', error);
      throw error;
    }
  }

  async execute(sql, params = []) {
    try {
      const [result] = await this.pool.execute(sql, params);
      return result;
    } catch (error) {
      console.error('Database execute error:', error);
      throw error;
    }
  }

  async getConnection() {
    return await this.pool.getConnection();
  }

  async beginTransaction(connection) {
    return await connection.beginTransaction();
  }

  async commit(connection) {
    return await connection.commit();
  }

  async rollback(connection) {
    return await connection.rollback();
  }
}

module.exports = new Database();