const mysql = require('mysql2/promise');
require('dotenv').config();

async function testDB() {
  try {
    const connection = await mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      port: process.env.DB_PORT
    });
    
    console.log('✅ Database connected successfully!');
    
    // Test tables
    const [tables] = await connection.execute('SHOW TABLES');
    console.log('📊 Tables:', tables);
    
    await connection.end();
    return true;
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    return false;
  }
}

testDB();