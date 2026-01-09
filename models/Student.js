const db = require('../config/database');

class Student {
  // Create students table
  static createTable() {
    const sql = `
      CREATE TABLE IF NOT EXISTS students (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_code VARCHAR(20) UNIQUE NOT NULL,
        first_name VARCHAR(100) NOT NULL,
        other_names VARCHAR(100) NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        sex ENUM('Male', 'Female') NOT NULL,
        date_of_birth DATE NOT NULL,
        place_of_birth VARCHAR(100) NOT NULL,
        home_district VARCHAR(100) NOT NULL,
        religion VARCHAR(50) NOT NULL,
        nationality VARCHAR(50) NOT NULL,
        parent_guardian_name VARCHAR(100) NOT NULL,
        parent_guardian_occupation VARCHAR(100),
        telephone VARCHAR(20) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `;
    
    return db.promise().execute(sql);
  }

  // Create a new student
  static create(studentData) {
    const {
      student_code,
      first_name,
      other_names,
      email,
      sex,
      date_of_birth,
      place_of_birth,
      home_district,
      religion,
      nationality,
      parent_guardian_name,
      parent_guardian_occupation,
      telephone
    } = studentData;

    const sql = `
      INSERT INTO students (
        student_code, first_name, other_names, email, sex, date_of_birth,
        place_of_birth, home_district, religion, nationality,
        parent_guardian_name, parent_guardian_occupation, telephone
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    return db.promise().execute(sql, [
      student_code, first_name, other_names, email, sex, date_of_birth,
      place_of_birth, home_district, religion, nationality,
      parent_guardian_name, parent_guardian_occupation, telephone
    ]);
  }

  // Find student by email
  static findByEmail(email) {
    const sql = 'SELECT * FROM students WHERE email = ?';
    return db.promise().execute(sql, [email]);
  }

  // Find student by ID
  static findById(id) {
    const sql = 'SELECT * FROM students WHERE id = ?';
    return db.promise().execute(sql, [id]);
  }

  // Generate unique student code
  static generateStudentCode() {
    const prefix = 'SMAGOK';
    const timestamp = Date.now().toString().slice(-6);
    const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    return `${prefix}${timestamp}${random}`;
  }
}

module.exports = Student;