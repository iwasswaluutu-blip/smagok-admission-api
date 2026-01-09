const express = require('express');
const router = express.Router();
const StudentController = require('../controllers/studentController');

// Get student profile by ID
router.get('/profile/:id', StudentController.getStudentProfile);

// Get student by email
router.get('/email/:email', StudentController.getStudentByEmail);

// Update student information
router.put('/:id', StudentController.updateStudent);

// Get all students (admin)
router.get('/all', StudentController.getAllStudents);

// Search students
router.get('/search', StudentController.searchStudents);

module.exports = router;