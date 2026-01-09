const Student = require('../models/Student');
const Admission = require('../models/Admission');

class StudentController {
  // Get student profile by ID
  static async getStudentProfile(req, res) {
    try {
      const { id } = req.params;

      const [student] = await Student.findById(id);
      
      if (student.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Student not found'
        });
      }

      // Get student's admission applications
      const [admissions] = await Admission.findByStudentId(id);

      res.json({
        success: true,
        data: {
          ...student[0],
          admissions: admissions
        }
      });

    } catch (error) {
      console.error('Error fetching student profile:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch student profile',
        error: error.message
      });
    }
  }

  // Get student by email
  static async getStudentByEmail(req, res) {
    try {
      const { email } = req.params;

      const [student] = await Student.findByEmail(email);
      
      if (student.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Student not found'
        });
      }

      res.json({
        success: true,
        data: student[0]
      });

    } catch (error) {
      console.error('Error fetching student:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch student',
        error: error.message
      });
    }
  }

  // Update student information
  static async updateStudent(req, res) {
    try {
      const { id } = req.params;
      const updateData = req.body;

      // Check if student exists
      const [existingStudent] = await Student.findById(id);
      if (existingStudent.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Student not found'
        });
      }

      // Update student
      const sql = `
        UPDATE students SET 
          first_name = ?, other_names = ?, email = ?, sex = ?, 
          date_of_birth = ?, place_of_birth = ?, home_district = ?,
          religion = ?, nationality = ?, parent_guardian_name = ?,
          parent_guardian_occupation = ?, telephone = ?
        WHERE id = ?
      `;

      const [result] = await db.promise().execute(sql, [
        updateData.first_name,
        updateData.other_names,
        updateData.email,
        updateData.sex,
        updateData.date_of_birth,
        updateData.place_of_birth,
        updateData.home_district,
        updateData.religion,
        updateData.nationality,
        updateData.parent_guardian_name,
        updateData.parent_guardian_occupation,
        updateData.telephone,
        id
      ]);

      res.json({
        success: true,
        message: 'Student information updated successfully',
        data: { affectedRows: result.affectedRows }
      });

    } catch (error) {
      console.error('Error updating student:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to update student information',
        error: error.message
      });
    }
  }

  // Get all students (for admin)
  static async getAllStudents(req, res) {
    try {
      const sql = `
        SELECT s.*, 
               COUNT(a.id) as application_count,
               MAX(a.created_at) as last_application_date
        FROM students s
        LEFT JOIN admissions a ON s.id = a.student_id
        GROUP BY s.id
        ORDER BY s.created_at DESC
      `;

      const [students] = await db.promise().execute(sql);

      res.json({
        success: true,
        data: students
      });

    } catch (error) {
      console.error('Error fetching students:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch students',
        error: error.message
      });
    }
  }

  // Search students
  static async searchStudents(req, res) {
    try {
      const { query } = req.query;

      if (!query) {
        return res.status(400).json({
          success: false,
          message: 'Search query is required'
        });
      }

      const sql = `
        SELECT * FROM students 
        WHERE first_name LIKE ? OR other_names LIKE ? OR email LIKE ? OR student_code LIKE ?
        ORDER BY first_name
      `;

      const searchTerm = `%${query}%`;
      const [students] = await db.promise().execute(sql, [
        searchTerm, searchTerm, searchTerm, searchTerm
      ]);

      res.json({
        success: true,
        data: students
      });

    } catch (error) {
      console.error('Error searching students:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to search students',
        error: error.message
      });
    }
  }
}

module.exports = StudentController;