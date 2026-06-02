import bcrypt from 'bcryptjs';
import pool from '../config/db.js';
import dotenv from 'dotenv';

dotenv.config();

async function seed() {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminFirst = process.env.ADMIN_FIRST_NAME || 'Admin';
  const adminLast = process.env.ADMIN_LAST_NAME || 'DineCraft';

  if (!process.env.DB_PASSWORD) {
    console.error('\n❌ Set DB_PASSWORD in backend/.env first.\n');
    process.exit(1);
  }

  if (!adminEmail || !adminPassword) {
    console.error('\n❌ Set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env first.');
    console.error('   Then run: npm run setup\n');
    process.exit(1);
  }

  if (adminPassword.length < 6) {
    console.error('\n❌ ADMIN_PASSWORD must be at least 6 characters.\n');
    process.exit(1);
  }

  try {
    const hashed = await bcrypt.hash(adminPassword, 10);

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [adminEmail]);
    if (existing.length) {
      await pool.query(
        `UPDATE users SET password = ?, first_name = ?, last_name = ?, role_id = 2, status = 'active' WHERE email = ?`,
        [hashed, adminFirst, adminLast, adminEmail]
      );
      console.log('✅ Admin account updated.');
    } else {
      await pool.query(
        `INSERT INTO users (role_id, email, password, first_name, last_name, phone, status)
         VALUES (2, ?, ?, ?, ?, '+91 9876543210', 'active')`,
        [adminEmail, hashed, adminFirst, adminLast]
      );
      console.log('✅ Admin account created.');
    }

    console.log('\n--- Admin login (use on Sign In page) ---');
    console.log(`   Email:    ${adminEmail}`);
    console.log(`   Password: (the ADMIN_PASSWORD you set in .env)`);
    console.log('\n--- Customer accounts ---');
    console.log('   Register any email at http://localhost:5173/register\n');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Setup failed:', err.message);
    if (err.code === 'ER_BAD_DB_ERROR') {
      console.error('   Database missing. Run schema.sql first (see README).\n');
    }
    process.exit(1);
  }
}

seed();
