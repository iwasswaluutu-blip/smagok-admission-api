const express = require('express');
const router = express.Router();
const AdmissionController = require('../controllers/admissionController');
const upload = require('../middleware/uploadMiddleware');

// Submit admission application with file uploads
router.post('/submit', 
  upload.fields([
    { name: 'results_screenshot', maxCount: 1 },
    { name: 'academic_report', maxCount: 1 }
  ]),
  AdmissionController.submitApplication
);

// Get application status
router.get('/status/:applicationCode', AdmissionController.getApplicationStatus);

// Get all applications (admin)
router.get('/all', AdmissionController.getAllApplications);

module.exports = router;