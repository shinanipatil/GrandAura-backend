import pool from '../config/db.js';
import { getPagination, paginatedResponse } from '../utils/pagination.js';

const releaseTable = async (conn, tableId) => {
  if (!tableId) return;
  await conn.query("UPDATE tables SET status = 'available' WHERE id = ?", [tableId]);
};

/** Mark table as assigned — uses pending, falls back to reserved if ENUM not migrated */
const markTableAssigned = async (conn, tableId) => {
  if (!tableId) return;
  try {
    await conn.query("UPDATE tables SET status = 'pending' WHERE id = ?", [tableId]);
  } catch (err) {
    if (err.code === 'WARN_DATA_TRUNCATED' || err.message?.includes('Data truncated')) {
      await conn.query("UPDATE tables SET status = 'reserved' WHERE id = ?", [tableId]);
    } else {
      throw err;
    }
  }
};

export const createReservation = async (req, res, next) => {
  try {
    const { reservation_date, reservation_time, guests, special_requests } = req.body;

    const [result] = await pool.query(
      `INSERT INTO reservations (user_id, reservation_date, reservation_time, guests, special_requests)
       VALUES (?, ?, ?, ?, ?)`,
      [req.user.id, reservation_date, reservation_time, guests, special_requests || null]
    );

    res.status(201).json({
      success: true,
      message: 'Reservation submitted. Awaiting confirmation.',
      data: { id: result.insertId },
    });
  } catch (err) {
    next(err);
  }
};

export const getMyReservations = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const [[{ total }]] = await pool.query(
      'SELECT COUNT(*) as total FROM reservations WHERE user_id = ?',
      [req.user.id]
    );
    const [rows] = await pool.query(
      `SELECT r.*, t.table_number, t.capacity FROM reservations r
       LEFT JOIN tables t ON r.table_id = t.id
       WHERE r.user_id = ? ORDER BY r.reservation_date DESC, r.reservation_time DESC
       LIMIT ? OFFSET ?`,
      [req.user.id, limit, offset]
    );
    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
};

export const updateReservation = async (req, res, next) => {
  try {
    const { reservation_date, reservation_time, guests, special_requests } = req.body;
    const [existing] = await pool.query(
      'SELECT * FROM reservations WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!existing.length) return res.status(404).json({ success: false, message: 'Reservation not found.' });
    if (!['pending', 'approved'].includes(existing[0].status)) {
      return res.status(400).json({ success: false, message: 'Cannot modify this reservation.' });
    }

    await pool.query(
      `UPDATE reservations SET reservation_date = ?, reservation_time = ?, guests = ?, special_requests = ?
       WHERE id = ?`,
      [reservation_date, reservation_time, guests, special_requests, req.params.id]
    );
    res.json({ success: true, message: 'Reservation updated.' });
  } catch (err) {
    next(err);
  }
};

export const cancelReservation = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT table_id FROM reservations WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!rows.length) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Reservation not found.' });
    }

    await conn.query(
      `UPDATE reservations SET status = 'cancelled' WHERE id = ? AND user_id = ?`,
      [req.params.id, req.user.id]
    );
    await releaseTable(conn, rows[0].table_id);
    await conn.commit();
    res.json({ success: true, message: 'Reservation cancelled.' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

// Admin
export const adminGetReservations = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { status, date } = req.query;

    let where = 'WHERE 1=1';
    const params = [];
    if (status) { where += ' AND r.status = ?'; params.push(status); }
    if (date) { where += ' AND r.reservation_date = ?'; params.push(date); }

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM reservations r ${where}`, params);
    const [rows] = await pool.query(
      `SELECT r.*, u.first_name, u.last_name, u.email, u.phone, t.table_number
       FROM reservations r JOIN users u ON r.user_id = u.id
       LEFT JOIN tables t ON r.table_id = t.id
       ${where} ORDER BY r.reservation_date, r.reservation_time LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
};

/** Dedicated: assign table to reservation */
export const assignTableToReservation = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const reservationId = req.params.id;
    const tableId = parseInt(req.body.table_id, 10);

    if (!tableId || Number.isNaN(tableId)) {
      return res.status(400).json({ success: false, message: 'Valid table_id is required.' });
    }

    await conn.beginTransaction();

    const [existing] = await conn.query(
      'SELECT id, table_id, status, guests FROM reservations WHERE id = ?',
      [reservationId]
    );
    if (!existing.length) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Reservation not found.' });
    }

    const prev = existing[0];

    const [tableRows] = await conn.query(
      'SELECT id, status, capacity FROM tables WHERE id = ?',
      [tableId]
    );
    if (!tableRows.length) {
      await conn.rollback();
      return res.status(400).json({ success: false, message: 'Table not found.' });
    }
    if (!['available', 'reserved'].includes(tableRows[0].status)) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `Table is not available (current status: ${tableRows[0].status}).`,
      });
    }
    if (tableRows[0].capacity < prev.guests) {
      await conn.rollback();
      return res.status(400).json({ success: false, message: 'Table capacity is too small for this party.' });
    }

    if (prev.table_id && prev.table_id !== tableId) {
      await releaseTable(conn, prev.table_id);
    }

    const newReservationStatus = prev.status === 'pending' ? 'approved' : prev.status;

    await conn.query(
      'UPDATE reservations SET status = ?, table_id = ? WHERE id = ?',
      [newReservationStatus, tableId, reservationId]
    );
    await markTableAssigned(conn, tableId);

    await conn.commit();
    res.json({
      success: true,
      message: 'Table assigned successfully.',
      data: { reservation_id: reservationId, table_id: tableId, table_status: 'pending' },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

export const updateReservationStatus = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { status } = req.body;
    const reservationId = req.params.id;

    if (!status) {
      return res.status(400).json({ success: false, message: 'Status is required.' });
    }

    await conn.beginTransaction();

    const [existing] = await conn.query(
      'SELECT id, table_id FROM reservations WHERE id = ?',
      [reservationId]
    );
    if (!existing.length) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Reservation not found.' });
    }

    const prev = existing[0];

    await conn.query('UPDATE reservations SET status = ? WHERE id = ?', [status, reservationId]);

    if (['cancelled', 'rejected', 'completed'].includes(status) && prev.table_id) {
      await releaseTable(conn, prev.table_id);
    }

    await conn.commit();
    res.json({ success: true, message: 'Reservation updated.' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

export const getTables = async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM tables ORDER BY table_number');
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

export const createTable = async (req, res, next) => {
  try {
    const { table_number, capacity, status, location } = req.body;
    const [result] = await pool.query(
      'INSERT INTO tables (table_number, capacity, status, location) VALUES (?, ?, ?, ?)',
      [table_number, capacity, status || 'available', location]
    );
    res.status(201).json({ success: true, data: { id: result.insertId } });
  } catch (err) {
    next(err);
  }
};

export const updateTable = async (req, res, next) => {
  try {
    const tableId = req.params.tableId || req.params.id;
    const { table_number, capacity, status, location } = req.body;
    await pool.query(
      'UPDATE tables SET table_number = ?, capacity = ?, status = ?, location = ? WHERE id = ?',
      [table_number, capacity, status, location, tableId]
    );
    res.json({ success: true, message: 'Table updated.' });
  } catch (err) {
    next(err);
  }
};

export const deleteTable = async (req, res, next) => {
  try {
    const tableId = req.params.tableId || req.params.id;
    await pool.query('DELETE FROM tables WHERE id = ?', [tableId]);
    res.json({ success: true, message: 'Table deleted.' });
  } catch (err) {
    next(err);
  }
};
