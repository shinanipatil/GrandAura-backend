import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..', '..');

async function execFile(connection, filePath, label) {
  console.log(`Running ${label}...`);
  const sql = fs.readFileSync(filePath, 'utf8');
  await connection.query(sql);
}

async function init() {
  if (!process.env.DB_PASSWORD) {
    console.error('❌ Set DB_PASSWORD in backend/.env');
    process.exit(1);
  }

  const config = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD,
    port: parseInt(process.env.DB_PORT || '3306', 10),
    multipleStatements: true,
  };

  console.log('Connecting to MySQL...');
  const conn = await mysql.createConnection(config);

  const schemaPath = path.join(projectRoot, 'database', 'schema.sql');
  const seedPath = path.join(projectRoot, 'database', 'seed.sql');

  await execFile(conn, schemaPath, 'schema.sql');
  await execFile(conn, seedPath, 'seed.sql');

  await conn.query(`
    ALTER TABLE tables
    MODIFY COLUMN status ENUM('available', 'pending', 'occupied', 'reserved', 'maintenance')
    NOT NULL DEFAULT 'available'
  `);

  await conn.end();
  console.log('✅ Database "dinecraft" created with tables and sample data.\n');
}

init().catch((err) => {
  console.error('❌ Failed:', err.message);
  process.exit(1);
});
