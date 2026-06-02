import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

async function migrate() {
  if (!process.env.DB_PASSWORD) {
    console.error('❌ Set DB_PASSWORD in backend/.env');
    process.exit(1);
  }

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD,
    port: parseInt(process.env.DB_PORT || '3306', 10),
    database: process.env.DB_NAME || 'dinecraft',
    multipleStatements: true,
  });

  console.log('Updating tables.status ENUM to include "pending"...');

  await conn.query(`
    ALTER TABLE tables
    MODIFY COLUMN status ENUM('available', 'pending', 'occupied', 'reserved', 'maintenance')
    NOT NULL DEFAULT 'available'
  `);

  const [cols] = await conn.query(
    `SHOW COLUMNS FROM tables WHERE Field = 'status'`
  );
  console.log('✅ tables.status column:', cols[0]?.Type);

  await conn.end();
  console.log('✅ Migration complete.');
}

migrate().catch((err) => {
  console.error('❌ Migration failed:', err.message);
  process.exit(1);
});
