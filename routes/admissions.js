const express = require('express');
const router = express.Router();
const mysql = require('mysql2/promise');

// Create MySQL connection pool
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'school_admissions',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Submit admission form
router.post('/submit', async (req, res) => {
  let connection;
  try {
    const admissionData = req.body;
    
    // Generate reference if not provided
    const reference = admissionData.reference || `ADM-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    // Map frontend fields to database columns
    const {
      studentFullName,
      unebIndexNo,
      classApplied,
      dateOfBirth,
      religion,
      homeDistrict,
      nationality = 'Ugandan',
      sex,
      previousSchool,
      studentEmail,
      studentPhoneNo,
      parentGuardianName,
      parentOccupation,
      parentPhoneNo,
      parentEmail,
      homeAddress,
      grades,
      amount = 153000
    } = admissionData;

    // Validate required fields
    const requiredFields = [
      'studentFullName', 'unebIndexNo', 'classApplied', 'dateOfBirth',
      'sex', 'parentGuardianName', 'parentPhoneNo', 'grades'
    ];

    for (const field of requiredFields) {
      if (!admissionData[field]) {
        return res.status(400).json({
          success: false,
          message: `Missing required field: ${field}`
        });
      }
    }

    // Validate email format if provided
    if (studentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid student email format'
      });
    }

    if (parentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid parent email format'
      });
    }

    // Validate phone numbers
    const phoneRegex = /^(?:\+256|0)[7]\d{8}$/;
    const cleanedParentPhone = parentPhoneNo.replace(/\s/g, '');
    if (!phoneRegex.test(cleanedParentPhone)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid parent phone number format'
      });
    }

    if (studentPhoneNo) {
      const cleanedStudentPhone = studentPhoneNo.replace(/\s/g, '');
      if (!phoneRegex.test(cleanedStudentPhone)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid student phone number format'
        });
      }
    }

    connection = await pool.getConnection();

    // Check if reference already exists
    const [existing] = await connection.execute(
      'SELECT id FROM admissions WHERE reference = ?',
      [reference]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Duplicate admission reference'
      });
    }

    // Insert admission record
    const [result] = await connection.execute(
      `INSERT INTO admissions (
        student_full_name, uneb_index_no, class_applied, date_of_birth,
        religion, home_district, nationality, sex, previous_school,
        student_email, student_phone_no, parent_guardian_name,
        parent_occupation, parent_phone_no, parent_email, home_address,
        grades, reference, amount, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        studentFullName, unebIndexNo, classApplied, dateOfBirth,
        religion, homeDistrict, nationality, sex, previousSchool,
        studentEmail, studentPhoneNo, parentGuardianName,
        parentOccupation, parentPhoneNo, parentEmail, homeAddress,
        grades, reference, amount, 'PENDING_PAYMENT'
      ]
    );

    console.log('✅ Admission submitted:', reference, 'ID:', result.insertId);

    // Return admission data with reference
    const admissionRecord = {
      id: result.insertId,
      reference,
      studentFullName,
      unebIndexNo,
      classApplied,
      dateOfBirth,
      religion,
      homeDistrict,
      nationality,
      sex,
      previousSchool,
      studentEmail,
      studentPhoneNo,
      parentGuardianName,
      parentOccupation,
      parentPhoneNo,
      parentEmail,
      homeAddress,
      grades,
      amount,
      status: 'PENDING_PAYMENT',
      createdAt: new Date().toISOString()
    };

    res.json({
      success: true,
      message: 'Admission submitted successfully',
      data: admissionRecord
    });

  } catch (error) {
    console.error('Admission submission error:', error);
    
    // Handle duplicate reference error
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: 'Duplicate admission reference'
      });
    }

    // Handle other database errors
    if (error.code === 'ER_NO_REFERENCED_ROW_2' || error.code === '1452') {
      return res.status(400).json({
        success: false,
        message: 'Invalid reference or foreign key constraint failed'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to submit admission form',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

// Get admission status by reference
router.get('/status/:reference', async (req, res) => {
  let connection;
  try {
    const { reference } = req.params;
    
    if (!reference) {
      return res.status(400).json({
        success: false,
        message: 'Reference parameter is required'
      });
    }

    connection = await pool.getConnection();

    // Get admission with payment status
    const [rows] = await connection.execute(
      `SELECT 
        a.*,
        pt.transaction_id,
        pt.status as payment_status,
        pt.provider,
        pt.created_at as payment_created_at,
        pt.completed_at as payment_completed_at
      FROM admissions a
      LEFT JOIN payment_transactions pt ON a.reference = pt.admission_reference
      WHERE a.reference = ?
      ORDER BY pt.created_at DESC
      LIMIT 1`,
      [reference]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Admission not found'
      });
    }

    const admission = rows[0];

    // Convert database field names to camelCase for frontend
    const formattedAdmission = {
      id: admission.id,
      studentFullName: admission.student_full_name,
      unebIndexNo: admission.uneb_index_no,
      classApplied: admission.class_applied,
      dateOfBirth: admission.date_of_birth,
      religion: admission.religion,
      homeDistrict: admission.home_district,
      nationality: admission.nationality,
      sex: admission.sex,
      previousSchool: admission.previous_school,
      studentEmail: admission.student_email,
      studentPhoneNo: admission.student_phone_no,
      parentGuardianName: admission.parent_guardian_name,
      parentOccupation: admission.parent_occupation,
      parentPhoneNo: admission.parent_phone_no,
      parentEmail: admission.parent_email,
      homeAddress: admission.home_address,
      grades: admission.grades,
      reference: admission.reference,
      amount: parseFloat(admission.amount),
      status: admission.status,
      transactionId: admission.transaction_id,
      paymentStatus: admission.payment_status,
      provider: admission.provider,
      createdAt: admission.created_at,
      updatedAt: admission.updated_at,
      paidAt: admission.paid_at
    };

    res.json({
      success: true,
      data: formattedAdmission
    });

  } catch (error) {
    console.error('Admission status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get admission status',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

// Get admission by ID
router.get('/:id', async (req, res) => {
  let connection;
  try {
    const { id } = req.params;
    
    if (!id || isNaN(id)) {
      return res.status(400).json({
        success: false,
        message: 'Valid ID is required'
      });
    }

    connection = await pool.getConnection();

    const [rows] = await connection.execute(
      'SELECT * FROM admissions WHERE id = ?',
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Admission not found'
      });
    }

    const admission = rows[0];
    
    // Convert to camelCase
    const formattedAdmission = {
      id: admission.id,
      studentFullName: admission.student_full_name,
      unebIndexNo: admission.uneb_index_no,
      classApplied: admission.class_applied,
      dateOfBirth: admission.date_of_birth,
      religion: admission.religion,
      homeDistrict: admission.home_district,
      nationality: admission.nationality,
      sex: admission.sex,
      previousSchool: admission.previous_school,
      studentEmail: admission.student_email,
      studentPhoneNo: admission.student_phone_no,
      parentGuardianName: admission.parent_guardian_name,
      parentOccupation: admission.parent_occupation,
      parentPhoneNo: admission.parent_phone_no,
      parentEmail: admission.parent_email,
      homeAddress: admission.home_address,
      grades: admission.grades,
      reference: admission.reference,
      amount: parseFloat(admission.amount),
      status: admission.status,
      createdAt: admission.created_at,
      updatedAt: admission.updated_at,
      paidAt: admission.paid_at
    };

    res.json({
      success: true,
      data: formattedAdmission
    });

  } catch (error) {
    console.error('Get admission error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get admission',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

// Update admission status (e.g., after payment)
router.patch('/:reference/status', async (req, res) => {
  let connection;
  try {
    const { reference } = req.params;
    const { status, transactionId, paidAt } = req.body;
    
    if (!reference) {
      return res.status(400).json({
        success: false,
        message: 'Reference is required'
      });
    }

    if (!status || !['PAID', 'PENDING_PAYMENT', 'CANCELLED', 'EXPIRED'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Valid status is required'
      });
    }

    connection = await pool.getConnection();

    // Build update query dynamically
    const updates = ['status = ?'];
    const values = [status];

    if (transactionId) {
      updates.push('transaction_id = ?');
      values.push(transactionId);
    }

    if (paidAt) {
      updates.push('paid_at = ?');
      values.push(new Date(paidAt));
    }

    values.push(reference); // For WHERE clause

    const [result] = await connection.execute(
      `UPDATE admissions SET ${updates.join(', ')} WHERE reference = ?`,
      values
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: 'Admission not found'
      });
    }

    // Get updated record
    const [rows] = await connection.execute(
      'SELECT * FROM admissions WHERE reference = ?',
      [reference]
    );

    const updatedAdmission = rows[0];

    res.json({
      success: true,
      message: 'Admission status updated successfully',
      data: {
        reference: updatedAdmission.reference,
        status: updatedAdmission.status,
        transactionId: updatedAdmission.transaction_id,
        paidAt: updatedAdmission.paid_at,
        updatedAt: updatedAdmission.updated_at
      }
    });

  } catch (error) {
    console.error('Update admission status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update admission status',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

// List admissions with pagination
router.get('/', async (req, res) => {
  let connection;
  try {
    const { page = 1, limit = 20, status, class: classFilter } = req.query;
    const offset = (page - 1) * limit;

    connection = await pool.getConnection();

    // Build WHERE clause
    const whereConditions = ['is_active = TRUE'];
    const values = [];

    if (status) {
      whereConditions.push('status = ?');
      values.push(status);
    }

    if (classFilter) {
      whereConditions.push('class_applied = ?');
      values.push(classFilter);
    }

    const whereClause = whereConditions.length > 0 
      ? `WHERE ${whereConditions.join(' AND ')}`
      : '';

    // Get total count
    const [countResult] = await connection.execute(
      `SELECT COUNT(*) as total FROM admissions ${whereClause}`,
      values
    );

    const total = countResult[0].total;

    // Get paginated data
    const [rows] = await connection.execute(
      `SELECT * FROM admissions 
       ${whereClause}
       ORDER BY created_at DESC 
       LIMIT ? OFFSET ?`,
      [...values, parseInt(limit), offset]
    );

    // Format response
    const admissions = rows.map(admission => ({
      id: admission.id,
      studentFullName: admission.student_full_name,
      unebIndexNo: admission.uneb_index_no,
      classApplied: admission.class_applied,
      sex: admission.sex,
      parentPhoneNo: admission.parent_phone_no,
      reference: admission.reference,
      amount: parseFloat(admission.amount),
      status: admission.status,
      createdAt: admission.created_at,
      paidAt: admission.paid_at
    }));

    res.json({
      success: true,
      data: admissions,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit)
      }
    });

  } catch (error) {
    console.error('List admissions error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to list admissions',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

// Health check endpoint
router.get('/health', async (req, res) => {
  let connection;
  try {
    connection = await pool.getConnection();
    
    // Test database connection
    await connection.execute('SELECT 1');
    
    // Get counts for monitoring
    const [totalAdmissions] = await connection.execute('SELECT COUNT(*) as count FROM admissions');
    const [pendingPayments] = await connection.execute(
      'SELECT COUNT(*) as count FROM admissions WHERE status = "PENDING_PAYMENT"'
    );
    const [paidAdmissions] = await connection.execute(
      'SELECT COUNT(*) as count FROM admissions WHERE status = "PAID"'
    );

    res.json({
      success: true,
      status: 'healthy',
      database: 'connected',
      counts: {
        totalAdmissions: totalAdmissions[0].count,
        pendingPayments: pendingPayments[0].count,
        paidAdmissions: paidAdmissions[0].count
      },
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('Health check error:', error);
    res.status(500).json({
      success: false,
      status: 'unhealthy',
      database: 'disconnected',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

module.exports = router;