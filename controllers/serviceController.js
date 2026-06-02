import pool from '../config/db.js';
import { getPagination, paginatedResponse } from '../utils/pagination.js';
import { slugify } from '../utils/tokens.js';

export const getServices = async (req, res, next) => {
  try {
    const { category } = req.query;
    let where = 'WHERE is_active = TRUE';
    const params = [];
    if (category) { where += ' AND category = ?'; params.push(category); }

    const [rows] = await pool.query(`SELECT * FROM services ${where} ORDER BY name`, params);

    for (const s of rows) {
      const [images] = await pool.query('SELECT * FROM service_images WHERE service_id = ?', [s.id]);
      s.images = images;
    }

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

export const getServiceBySlug = async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM services WHERE slug = ?', [req.params.slug]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Service not found.' });
    const [images] = await pool.query('SELECT * FROM service_images WHERE service_id = ?', [rows[0].id]);
    res.json({ success: true, data: { ...rows[0], images } });
  } catch (err) {
    next(err);
  }
};

export const createEventBooking = async (req, res, next) => {
  try {
    const { service_id, name, email, phone, event_date, guests, message } = req.body;
    const userId = req.user?.id || null;

    const [result] = await pool.query(
      `INSERT INTO event_bookings (user_id, service_id, name, email, phone, event_date, guests, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, service_id, name, email, phone, event_date, guests, message]
    );

    res.status(201).json({ success: true, message: 'Inquiry submitted. We will contact you soon.', data: { id: result.insertId } });
  } catch (err) {
    next(err);
  }
};

export const submitContact = async (req, res, next) => {
  try {
    const { name, email, phone, message } = req.body;
    await pool.query(
      'INSERT INTO contacts (name, email, phone, message) VALUES (?, ?, ?, ?)',
      [name, email, phone, message]
    );
    res.status(201).json({ success: true, message: 'Message sent successfully.' });
  } catch (err) {
    next(err);
  }
};

export const getReviews = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM reviews WHERE is_approved = TRUE ORDER BY is_featured DESC, created_at DESC LIMIT 10'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

// Admin
export const adminGetEventBookings = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { status } = req.query;
    let where = 'WHERE 1=1';
    const params = [];
    if (status) { where += ' AND eb.status = ?'; params.push(status); }

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM event_bookings eb ${where}`, params);
    const [rows] = await pool.query(
      `SELECT eb.*, s.name as service_name FROM event_bookings eb
       LEFT JOIN services s ON eb.service_id = s.id
       ${where} ORDER BY eb.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
};

export const updateEventBooking = async (req, res, next) => {
  try {
    const { status, admin_notes } = req.body;
    await pool.query(
      'UPDATE event_bookings SET status = ?, admin_notes = ? WHERE id = ?',
      [status, admin_notes, req.params.id]
    );
    res.json({ success: true, message: 'Booking updated.' });
  } catch (err) {
    next(err);
  }
};

export const adminGetContacts = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const [[{ total }]] = await pool.query('SELECT COUNT(*) as total FROM contacts');
    const [rows] = await pool.query('SELECT * FROM contacts ORDER BY created_at DESC LIMIT ? OFFSET ?', [limit, offset]);
    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
};

export const createService = async (req, res, next) => {
  try {
    const { name, category, description, pricing_info } = req.body;
    const slug = slugify(name);
    const image = req.file?.filename || null;
    const [result] = await pool.query(
      'INSERT INTO services (name, slug, category, description, pricing_info, image) VALUES (?, ?, ?, ?, ?, ?)',
      [name, slug, category, description, pricing_info, image]
    );
    res.status(201).json({ success: true, data: { id: result.insertId } });
  } catch (err) {
    next(err);
  }
};

export const updateService = async (req, res, next) => {
  try {
    const { name, category, description, pricing_info, is_active } = req.body;
    await pool.query(
      'UPDATE services SET name = ?, category = ?, description = ?, pricing_info = ?, is_active = ? WHERE id = ?',
      [name, category, description, pricing_info, is_active !== 'false', req.params.id]
    );
    res.json({ success: true, message: 'Service updated.' });
  } catch (err) {
    next(err);
  }
};
