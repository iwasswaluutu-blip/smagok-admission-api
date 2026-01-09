const db = require('../database/db');
const bcrypt = require('bcryptjs');

class User {
  static async create(userData) {
    const { name, email, phone, password, role = 'PARENT' } = userData;
    
    const passwordHash = await bcrypt.hash(password, 10);
    
    const sql = `
      INSERT INTO users (name, email, phone, role, password_hash)
      VALUES (?, ?, ?, ?, ?)
    `;
    
    const result = await db.execute(sql, [
      name, email, phone, role, passwordHash
    ]);
    
    return { id: result.insertId, email };
  }

  static async findByEmail(email) {
    const sql = `SELECT * FROM users WHERE email = ?`;
    const rows = await db.query(sql, [email]);
    return rows[0] || null;
  }

  static async findByPhone(phone) {
    const sql = `SELECT * FROM users WHERE phone = ?`;
    const rows = await db.query(sql, [phone]);
    return rows[0] || null;
  }

  static async verifyPassword(user, password) {
    return await bcrypt.compare(password, user.password_hash);
  }

  static async updateLastLogin(userId) {
    const sql = `UPDATE users SET last_login = NOW() WHERE id = ?`;
    await db.execute(sql, [userId]);
  }
}

module.exports = User;