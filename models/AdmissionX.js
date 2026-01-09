const db = require('../config/database');

class Admission {
  // Create admissions table
  static createTable() {
    const sql = `
      CREATE TABLE IF NOT EXISTS admissions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_id INT NOT NULL,
        application_code VARCHAR(20) UNIQUE NOT NULL,
        level ENUM('O-Level', 'A-Level') NOT NULL,
        class VARCHAR(10) NOT NULL,
        index_number VARCHAR(50) NOT NULL,
        former_school VARCHAR(200) NOT NULL,
        combination VARCHAR(100),
        results_screenshot_path VARCHAR(500),
        academic_report_path VARCHAR(500),
        interests TEXT,
        health_info TEXT,
        additional_info TEXT,
        status ENUM('pending', 'under_review', 'accepted', 'rejected') DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
      )
    `;
    
    return db.promise().execute(sql);
  }

  // Create a new admission application
  static create(admissionData) {
    const {
      student_id,
      application_code,
      level,
      class: classApplied,
      index_number,
      former_school,
      combination,
      results_screenshot_path,
      academic_report_path,
      interests,
      health_info,
      additional_info
    } = admissionData;

    const sql = `
      INSERT INTO admissions (
        student_id, application_code, level, class, index_number, former_school,
        combination, results_screenshot_path, academic_report_path,
        interests, health_info, additional_info
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    return db.promise().execute(sql, [
      student_id, application_code, level, classApplied, index_number, former_school,
      combination, results_screenshot_path, academic_report_path,
      interests, health_info, additional_info
    ]);
  }

  // Get admission by application code
  static findByApplicationCode(applicationCode) {
    const sql = `
      SELECT a.*, s.first_name, s.other_names, s.email, s.telephone 
      FROM admissions a 
      JOIN students s ON a.student_id = s.id 
      WHERE a.application_code = ?
    `;
    return db.promise().execute(sql, [applicationCode]);
  }

  // Get all admissions with student info
  static findAll() {
    const sql = `
      SELECT a.*, s.first_name, s.other_names, s.email, s.telephone 
      FROM admissions a 
      JOIN students s ON a.student_id = s.id 
      ORDER BY a.created_at DESC
    `;
    return db.promise().execute(sql);
  }

  // Update admission status
  static updateStatus(applicationCode, status) {
    const sql = 'UPDATE admissions SET status = ? WHERE application_code = ?';
    return db.promise().execute(sql, [status, applicationCode]);
  }

  // Generate unique application code
  static generateApplicationCode() {
    const prefix = 'APP';
    const timestamp = Date.now().toString().slice(-8);
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `${prefix}${timestamp}${random}`;
  }
}

module.exports = Admission;