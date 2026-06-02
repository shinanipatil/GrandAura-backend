import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

dotenv.config();

async function check() {
  if (!process.env.DB_PASSWORD) {
    console.error('\n❌ DB_PASSWORD is empty in backend/.env');
    console.error('   Open backend/.env and set DB_PASSWORD to your MySQL password.\n');
    process.exit(1);
  }

  try {
    const conn = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD,
      port: parseInt(process.env.DB_PORT || '3306', 10),
    });
    await conn.ping();
    console.log('✅ MySQL connection successful');

    const [dbs] = await conn.query('SHOW DATABASES LIKE ?', [process.env.DB_NAME || 'dinecraft']);
    if (!dbs.length) {
      console.warn(`\n⚠️  Database "${process.env.DB_NAME || 'dinecraft'}" not found.`);
      console.warn('   Run: mysql -u root -p < database/schema.sql');
      console.warn('   Then: mysql -u root -p dinecraft < database/seed.sql\n');
    } else {
      console.log(`✅ Database "${process.env.DB_NAME || 'dinecraft'}" exists`);
    }
    await conn.end();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ MySQL connection failed:', err.message);
    console.error('\n   Fix backend/.env:');
    console.error('   - DB_USER (usually root)');
    console.error('   - DB_PASSWORD (your MySQL password)\n');
    process.exit(1);
  }
}

check();
