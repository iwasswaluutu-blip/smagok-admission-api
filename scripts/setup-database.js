const db = require('../config/database');
const Student = require('../models/Student');
const Admission = require('../models/Admission');
const Payment = require('../models/Payment');

async function setupDatabase() {
  try {
    console.log('🔄 Setting up database tables...');
    
    await Student.createTable();
    console.log('✅ Students table created');
    
    await Admission.createTable();
    console.log('✅ Admissions table created');
    
    await Payment.createTable();
    console.log('✅ Payments table created');
    
    console.log('🎉 Database setup completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Database setup failed:', error);
    process.exit(1);
  }
}

setupDatabase();