const db = require('../config/database');

class Payment {
  // Create payments table
  static createTable() {
    const sql = `
      CREATE TABLE IF NOT EXISTS payments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        admission_id INT NOT NULL,
        payment_code VARCHAR(20) UNIQUE NOT NULL,
        amount DECIMAL(10,2) NOT NULL,
        method ENUM('mtn', 'airtel') NOT NULL,
        phone_number VARCHAR(20) NOT NULL,
        transaction_id VARCHAR(100),
        status ENUM('pending', 'processing', 'completed', 'failed') DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (admission_id) REFERENCES admissions(id) ON DELETE CASCADE
      )
    `;
    
    return db.promise().execute(sql);
  }

  // Create a new payment
  static create(paymentData) {
    const {
      admission_id,
      payment_code,
      amount,
      method,
      phone_number,
      transaction_id
    } = paymentData;

    const sql = `
      INSERT INTO payments (
        admission_id, payment_code, amount, method, phone_number, transaction_id
      ) VALUES (?, ?, ?, ?, ?, ?)
    `;

    return db.promise().execute(sql, [
      admission_id, payment_code, amount, method, phone_number, transaction_id
    ]);
  }

  // Update payment status
  static updateStatus(paymentCode, status, transactionId = null) {
    const sql = transactionId 
      ? 'UPDATE payments SET status = ?, transaction_id = ? WHERE payment_code = ?'
      : 'UPDATE payments SET status = ? WHERE payment_code = ?';
    
    const params = transactionId 
      ? [status, transactionId, paymentCode]
      : [status, paymentCode];

    return db.promise().execute(sql, params);
  }

  // Find payment by payment code
  static findByPaymentCode(paymentCode) {
    const sql = `
      SELECT p.*, a.application_code, s.first_name, s.other_names
      FROM payments p
      JOIN admissions a ON p.admission_id = a.id
      JOIN students s ON a.student_id = s.id
      WHERE p.payment_code = ?
    `;
    return db.promise().execute(sql, [paymentCode]);
  }

  // Generate unique payment code
  static generatePaymentCode() {
    const prefix = 'PAY';
    const timestamp = Date.now().toString().slice(-8);
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `${prefix}${timestamp}${random}`;
  }
}

module.exports = Payment;