const Student = require('../models/Student');
const Admission = require('../models/Admission');
const Payment = require('../models/Payment');

class AdmissionController {
  // Submit admission application
  static async submitApplication(req, res) {
    try {
      const {
        first_name, other_names, email, sex, date_of_birth, place_of_birth,
        home_district, religion, nationality, parent_guardian_name,
        parent_guardian_occupation, telephone, level, class: classApplied,
        index_number, former_school, combination, interests, health_info, additional_info
      } = req.body;

      // Check if student already exists with this email
      const [existingStudent] = await Student.findByEmail(email);
      let studentId;

      if (existingStudent.length > 0) {
        studentId = existingStudent[0].id;
      } else {
        // Create new student
        const studentCode = Student.generateStudentCode();
        const [studentResult] = await Student.create({
          student_code: studentCode,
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
        });
        studentId = studentResult.insertId;
      }

      // Create admission application
      const applicationCode = Admission.generateApplicationCode();
      
      // Handle file paths
      const results_screenshot_path = req.files?.results_screenshot?.[0]?.filename || null;
      const academic_report_path = req.files?.academic_report?.[0]?.filename || null;

      const [admissionResult] = await Admission.create({
        student_id: studentId,
        application_code: applicationCode,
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
      });

      // Create payment record
      const paymentCode = Payment.generatePaymentCode();
      const amount = process.env.APPLICATION_FEE || 50000;

      await Payment.create({
        admission_id: admissionResult.insertId,
        payment_code: paymentCode,
        amount: amount,
        method: 'pending', // Will be set when user selects payment method
        phone_number: telephone
      });

      res.status(201).json({
        success: true,
        message: 'Application submitted successfully',
        data: {
          application_code: applicationCode,
          payment_code: paymentCode,
          amount: amount
        }
      });

    } catch (error) {
      console.error('Error submitting application:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to submit application',
        error: error.message
      });
    }
  }

  // Get application status
  static async getApplicationStatus(req, res) {
    try {
      const { applicationCode } = req.params;

      const [application] = await Admission.findByApplicationCode(applicationCode);
      
      if (application.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Application not found'
        });
      }

      res.json({
        success: true,
        data: application[0]
      });

    } catch (error) {
      console.error('Error fetching application:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch application',
        error: error.message
      });
    }
  }

  // Get all applications (for admin)
  static async getAllApplications(req, res) {
    try {
      const [applications] = await Admission.findAll();

      res.json({
        success: true,
        data: applications
      });

    } catch (error) {
      console.error('Error fetching applications:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch applications',
        error: error.message
      });
    }
  }
}

module.exports = AdmissionController;