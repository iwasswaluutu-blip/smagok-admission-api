const db = require('../database/db');

class Admission {
  static async create(admissionData) {
    const {
      reference,
      studentName,
      dateOfBirth,
      gender,
      previousSchool,
      gradeApplyingFor,
      parentName,
      parentEmail,
      parentPhone,
      address,
      emergencyContact,
      amount,
      currency = 'UGX',
      status = 'PENDING',
      paymentStatus = 'PENDING'
    } = admissionData;

    const sql = `
      INSERT INTO admissions (
        reference, student_name, date_of_birth, gender, previous_school,
        grade_applying_for, parent_name, parent_email, parent_phone,
        address, emergency_contact, amount, currency, status, payment_status,
        submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
    `;

    const result = await db.execute(sql, [
      reference,
      studentName,
      dateOfBirth,
      gender,
      previousSchool || null,
      gradeApplyingFor,
      parentName,
      parentEmail,
      parentPhone,
      address || null,
      emergencyContact || null,
      amount || 150000,
      currency,
      status,
      paymentStatus
    ]);

    return { id: result.insertId, reference };
  }

  static async findByReference(reference) {
    const sql = `SELECT * FROM admissions WHERE reference = ?`;
    const rows = await db.query(sql, [reference]);
    return rows[0] || null;
  }

  static async findByParentPhone(phone, limit = 10) {
    const sql = `
      SELECT * FROM admissions 
      WHERE parent_phone = ? 
      ORDER BY created_at DESC 
      LIMIT ?
    `;
    return await db.query(sql, [phone, limit]);
  }

  static async updateStatus(reference, status, notes = null) {
    const sql = `
      UPDATE admissions 
      SET status = ?, notes = ?, reviewed_at = NOW(), updated_at = NOW()
      WHERE reference = ?
    `;
    await db.execute(sql, [status, notes, reference]);
    return this.findByReference(reference);
  }

  static async updatePaymentStatus(reference, paymentStatus, transactionId = null) {
    let sql, params;
    
    if (transactionId) {
      sql = `
        UPDATE admissions 
        SET payment_status = ?, payment_transaction_id = ?, 
            updated_at = NOW(), ${paymentStatus === 'COMPLETED' ? 'paid_at = NOW(),' : ''}
            ${paymentStatus === 'COMPLETED' ? 'status = "SUBMITTED"' : 'status = "PENDING"'}
        WHERE reference = ?
      `;
      params = [paymentStatus, transactionId, reference];
    } else {
      sql = `
        UPDATE admissions 
        SET payment_status = ?, updated_at = NOW()
        WHERE reference = ?
      `;
      params = [paymentStatus, reference];
    }
    
    await db.execute(sql, params);
    return this.findByReference(reference);
  }

  static async findPendingByPhone(phone) {
    const sql = `
      SELECT * FROM admissions 
      WHERE parent_phone = ? 
        AND payment_status IN ('PENDING', 'PROCESSING')
        AND status = 'PENDING'
      ORDER BY created_at DESC 
      LIMIT 5
    `;
    return await db.query(sql, [phone]);
  }

  static async existsByReference(reference) {
    const sql = `SELECT COUNT(*) as count FROM admissions WHERE reference = ?`;
    const rows = await db.query(sql, [reference]);
    return rows[0].count > 0;
  }

  static async search(params = {}) {
    let sql = `SELECT * FROM admissions WHERE 1=1`;
    const values = [];
    
    if (params.status) {
      sql += ` AND status = ?`;
      values.push(params.status);
    }
    
    if (params.paymentStatus) {
      sql += ` AND payment_status = ?`;
      values.push(params.paymentStatus);
    }
    
    if (params.startDate) {
      sql += ` AND created_at >= ?`;
      values.push(params.startDate);
    }
    
    if (params.endDate) {
      sql += ` AND created_at <= ?`;
      values.push(params.endDate);
    }
    
    sql += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    values.push(params.limit || 50, params.offset || 0);
    
    return await db.query(sql, values);
  }

  static async getStats() {
    const sql = `
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status = 'PAID' THEN 1 ELSE 0 END) as paid,
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN payment_status = 'COMPLETED' THEN amount ELSE 0 END) as total_revenue,
        DATE(created_at) as date
      FROM admissions
      WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `;
    return await db.query(sql);
  }
}

module.exports = Admission;