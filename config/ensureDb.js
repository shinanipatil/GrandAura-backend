import pool from './db.js';

/** Runs after server starts — does not block API from accepting requests */
export async function ensureDatabase() {
  try {
    await pool.query('SELECT 1');
    await pool.query(`
      ALTER TABLE tables
      MODIFY COLUMN status ENUM('available', 'pending', 'occupied', 'reserved', 'maintenance')
      NOT NULL DEFAULT 'available'
    `);
    console.log('Database schema OK (tables.status includes pending)');
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') {
      console.warn('Database tables missing. Run: npm run init-db');
    } else {
      console.warn('Schema check (non-fatal):', err.message);
    }
  }
}
