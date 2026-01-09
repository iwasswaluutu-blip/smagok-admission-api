const db = require('../database/db');

class Payment {
  static async create(paymentData) {
    const {
      transactionId,
      reference,
      admissionReference,
      amount,
      currency = 'UGX',
      phoneNumber,
      provider,
      status = 'PENDING',
      zengaStatus = 'PENDING',
      providerRequest = null,
      providerResponse = null,
      metadata = null
    } = paymentData;

    const sql = `
      INSERT INTO payments (
        transaction_id, reference, admission_reference, amount, currency,
        phone_number, provider, status, zenga_status, provider_request,
        provider_response, metadata, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))
    `;

    const result = await db.execute(sql, [
      transactionId,
      reference,
      admissionReference,
      amount,
      currency,
      phoneNumber,
      provider,
      status,
      zengaStatus,
      providerRequest ? JSON.stringify(providerRequest) : null,
      providerResponse ? JSON.stringify(providerResponse) : null,
      metadata ? JSON.stringify(metadata) : null
    ]);

    return { id: result.insertId, transactionId };
  }

  static async findByTransactionId(transactionId) {
    const sql = `SELECT * FROM payments WHERE transaction_id = ?`;
    const rows = await db.query(sql, [transactionId]);
    return rows[0] || null;
  }

  static async findByAdmissionReference(admissionReference) {
    const sql = `
      SELECT * FROM payments 
      WHERE admission_reference = ? 
      ORDER BY created_at DESC
    `;
    return await db.query(sql, [admissionReference]);
  }

  static async updateStatus(transactionId, status, zengaStatus = null, callbackData = null) {
    const connection = await db.getConnection();
    
    try {
      await connection.beginTransaction();
      
      let sql = `UPDATE payments SET status = ?, updated_at = NOW()`;
      const values = [status];
      
      if (zengaStatus) {
        sql += `, zenga_status = ?`;
        values.push(zengaStatus);
      }
      
      if (callbackData) {
        sql += `, callback_data = ?, webhook_received = TRUE, webhook_received_at = NOW()`;
        values.push(JSON.stringify(callbackData));
      }
      
      if (status === 'SUCCESSFUL') {
        sql += `, completed_at = NOW()`;
      }
      
      sql += ` WHERE transaction_id = ?`;
      values.push(transactionId);
      
      await connection.execute(sql, values);
      
      // Get updated payment
      const [rows] = await connection.execute(
        `SELECT * FROM payments WHERE transaction_id = ?`,
        [transactionId]
      );
      
      await connection.commit();
      return rows[0];
      
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  static async findPendingPayments() {
    const sql = `
      SELECT * FROM payments 
      WHERE status IN ('PENDING', 'PROCESSING') 
        AND expires_at > NOW()
      ORDER BY created_at ASC
    `;
    return await db.query(sql);
  }

  static async findExpiredPayments() {
    const sql = `
      SELECT * FROM payments 
      WHERE status IN ('PENDING', 'PROCESSING') 
        AND expires_at <= NOW()
    `;
    return await db.query(sql);
  }

  static async markAsExpired(transactionId) {
    const sql = `
      UPDATE payments 
      SET status = 'EXPIRED', updated_at = NOW()
      WHERE transaction_id = ? AND status IN ('PENDING', 'PROCESSING')
    `;
    await db.execute(sql, [transactionId]);
  }

  static async getPaymentStats() {
    const sql = `
      SELECT 
        COUNT(*) as total_payments,
        SUM(CASE WHEN status = 'SUCCESSFUL' THEN 1 ELSE 0 END) as successful_payments,
        SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) as failed_payments,
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending_payments,
        SUM(CASE WHEN status = 'SUCCESSFUL' THEN amount ELSE 0 END) as total_amount,
        provider,
        DATE(created_at) as date
      FROM payments
      WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
      GROUP BY provider, DATE(created_at)
      ORDER BY date DESC, provider
    `;
    return await db.query(sql);
  }

  static async search(params = {}) {
    let sql = `SELECT * FROM payments WHERE 1=1`;
    const values = [];
    
    if (params.transactionId) {
      sql += ` AND transaction_id LIKE ?`;
      values.push(`%${params.transactionId}%`);
    }
    
    if (params.admissionReference) {
      sql += ` AND admission_reference = ?`;
      values.push(params.admissionReference);
    }
    
    if (params.phoneNumber) {
      sql += ` AND phone_number = ?`;
      values.push(params.phoneNumber);
    }
    
    if (params.status) {
      sql += ` AND status = ?`;
      values.push(params.status);
    }
    
    if (params.provider) {
      sql += ` AND provider = ?`;
      values.push(params.provider);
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
}

module.exports = Payment;