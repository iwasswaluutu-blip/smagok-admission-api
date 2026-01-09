const Admission = require('../models/Admission');
const Payment = require('../models/Payment');
const { validationResult } = require('express-validator');

const submitAdmission = async (req, res) => {
  try {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const {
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
      reference,
      amount = process.env.ADMISSION_FEE_UGX || 150000
    } = req.body;

    // Validate phone number
    const phoneRegex = /^(?:\+256|0)[7]\d{8}$/;
    const cleanedPhone = parentPhone.replace(/\s/g, '');
    if (!phoneRegex.test(cleanedPhone)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid phone number format. Use 0712345678 or +256712345678'
      });
    }

    // Generate reference if not provided
    const admissionReference = reference || `ADM-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;

    // Check if reference already exists
    const exists = await Admission.existsByReference(admissionReference);
    if (exists) {
      return res.status(400).json({
        success: false,
        message: 'Admission reference already exists'
      });
    }

    // Create admission record
    const admissionData = {
      reference: admissionReference,
      studentName,
      dateOfBirth,
      gender,
      previousSchool: previousSchool || null,
      gradeApplyingFor,
      parentName,
      parentEmail,
      parentPhone: cleanedPhone,
      address: address || null,
      emergencyContact: emergencyContact || null,
      amount: parseFloat(amount),
      status: 'PENDING',
      paymentStatus: 'PENDING'
    };

    const admission = await Admission.create(admissionData);

    res.status(201).json({
      success: true,
      message: 'Admission submitted successfully',
      data: {
        admissionReference: admission.reference,
        admissionId: admission.id,
        status: 'PENDING',
        paymentRequired: true,
        amount: admissionData.amount
      }
    });

  } catch (error) {
    console.error('Admission submission error:', error);
    
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({
        success: false,
        message: 'Duplicate admission reference'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to submit admission',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

const getAdmissionByReference = async (req, res) => {
  try {
    const { reference } = req.params;

    const admission = await Admission.findByReference(reference);
    
    if (!admission) {
      return res.status(404).json({
        success: false,
        message: 'Admission not found'
      });
    }

    // Get associated payments
    const payments = await Payment.findByAdmissionReference(reference);

    res.json({
      success: true,
      data: {
        admission,
        payments
      }
    });

  } catch (error) {
    console.error('Get admission error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch admission'
    });
  }
};

const getAdmissionsByPhone = async (req, res) => {
  try {
    const { phone } = req.params;
    const { limit = 10 } = req.query;

    // Validate phone format
    const cleanedPhone = phone.replace(/\s/g, '');
    const phoneRegex = /^(?:\+256|0|256)[7]\d{8}$/;
    if (!phoneRegex.test(cleanedPhone)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid phone number format'
      });
    }

    const admissions = await Admission.findByParentPhone(cleanedPhone, parseInt(limit));

    res.json({
      success: true,
      data: admissions,
      count: admissions.length
    });

  } catch (error) {
    console.error('Get admissions by phone error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch admissions'
    });
  }
};

const getPendingAdmissions = async (req, res) => {
  try {
    const { phone } = req.query;

    if (!phone) {
      return res.status(400).json({
        success: false,
        message: 'Phone number is required'
      });
    }

    const cleanedPhone = phone.replace(/\s/g, '');
    const admissions = await Admission.findPendingByPhone(cleanedPhone);

    res.json({
      success: true,
      data: admissions
    });

  } catch (error) {
    console.error('Get pending admissions error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch pending admissions'
    });
  }
};

const updateAdmissionStatus = async (req, res) => {
  try {
    const { reference } = req.params;
    const { status, notes } = req.body;

    const validStatuses = ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CANCELLED'];
    
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status'
      });
    }

    const admission = await Admission.updateStatus(reference, status, notes);

    if (!admission) {
      return res.status(404).json({
        success: false,
        message: 'Admission not found'
      });
    }

    res.json({
      success: true,
      message: 'Admission status updated',
      data: admission
    });

  } catch (error) {
    console.error('Update admission error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update admission'
    });
  }
};

module.exports = {
  submitAdmission,
  getAdmissionByReference,
  getAdmissionsByPhone,
  getPendingAdmissions,
  updateAdmissionStatus
};