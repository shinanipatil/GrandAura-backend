import pool from '../config/db.js';
import { getPagination, paginatedResponse } from '../utils/pagination.js';
import { slugify } from '../utils/tokens.js';
import { getUploadUrl } from '../middleware/upload.js';

const formatDish = (d) => ({
  ...d,
  image: d.image ? (d.image.startsWith('http') ? d.image : getUploadUrl(d.image.replace(/^.*[\\/]/, ''), 'dishes') || d.image) : null,
});

// Public
export const getCategories = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM categories WHERE is_active = TRUE ORDER BY sort_order, name'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

export const getDishes = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { category, search, featured } = req.query;

    let where = 'WHERE d.is_available = TRUE';
    const params = [];

    if (category) {
      where += ' AND (c.slug = ? OR c.id = ?)';
      params.push(category, category);
    }
    if (search) {
      where += ' AND (d.name LIKE ? OR d.description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (featured === 'true') {
      where += ' AND d.is_featured = TRUE';
    }

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM dishes d JOIN categories c ON d.category_id = c.id ${where}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT d.*, c.name as category_name, c.slug as category_slug
       FROM dishes d JOIN categories c ON d.category_id = c.id
       ${where} ORDER BY d.is_featured DESC, d.name LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json(paginatedResponse(rows.map(formatDish), total, page, limit));
  } catch (err) {
    next(err);
  }
};

export const getDishById = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT d.*, c.name as category_name FROM dishes d
       JOIN categories c ON d.category_id = c.id WHERE d.id = ? OR d.slug = ?`,
      [req.params.id, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Dish not found.' });

    const [images] = await pool.query('SELECT * FROM dish_images WHERE dish_id = ?', [rows[0].id]);
    res.json({ success: true, data: { ...formatDish(rows[0]), images } });
  } catch (err) {
    next(err);
  }
};

// Admin
export const adminGetDishes = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { search, category } = req.query;

    let where = 'WHERE 1=1';
    const params = [];
    if (search) {
      where += ' AND d.name LIKE ?';
      params.push(`%${search}%`);
    }
    if (category) {
      where += ' AND d.category_id = ?';
      params.push(category);
    }

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM dishes d ${where}`,
      params
    );
    const [rows] = await pool.query(
      `SELECT d.*, c.name as category_name FROM dishes d
       JOIN categories c ON d.category_id = c.id ${where}
       ORDER BY d.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json(paginatedResponse(rows.map(formatDish), total, page, limit));
  } catch (err) {
    next(err);
  }
};

export const createDish = async (req, res, next) => {
  try {
    const { name, description, category_id, price, is_featured, is_available } = req.body;
    const slug = slugify(name);
    const image = req.file ? req.file.filename : null;

    const [result] = await pool.query(
      `INSERT INTO dishes (category_id, name, slug, description, price, image, is_featured, is_available)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [category_id, name, slug, description, price, image, is_featured === 'true', is_available !== 'false']
    );

    if (req.file) {
      await pool.query(
        'INSERT INTO dish_images (dish_id, image_url, is_primary) VALUES (?, ?, TRUE)',
        [result.insertId, image]
      );
    }

    res.status(201).json({ success: true, message: 'Dish created.', data: { id: result.insertId } });
  } catch (err) {
    next(err);
  }
};

export const updateDish = async (req, res, next) => {
  try {
    const { name, description, category_id, price, is_featured, is_available } = req.body;
    const updates = [];
    const params = [];

    if (name) { updates.push('name = ?', 'slug = ?'); params.push(name, slugify(name)); }
    if (description !== undefined) { updates.push('description = ?'); params.push(description); }
    if (category_id) { updates.push('category_id = ?'); params.push(category_id); }
    if (price) { updates.push('price = ?'); params.push(price); }
    if (is_featured !== undefined) { updates.push('is_featured = ?'); params.push(is_featured === 'true'); }
    if (is_available !== undefined) { updates.push('is_available = ?'); params.push(is_available !== 'false'); }
    if (req.file) { updates.push('image = ?'); params.push(req.file.filename); }

    if (!updates.length) {
      return res.status(400).json({ success: false, message: 'No fields to update.' });
    }

    params.push(req.params.id);
    await pool.query(`UPDATE dishes SET ${updates.join(', ')} WHERE id = ?`, params);

    res.json({ success: true, message: 'Dish updated.' });
  } catch (err) {
    next(err);
  }
};

export const deleteDish = async (req, res, next) => {
  try {
    await pool.query('DELETE FROM dishes WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Dish deleted.' });
  } catch (err) {
    next(err);
  }
};

export const createCategory = async (req, res, next) => {
  try {
    const { name, description, sort_order } = req.body;
    const slug = slugify(name);
    const image = req.file?.filename || null;

    const [result] = await pool.query(
      'INSERT INTO categories (name, slug, description, image, sort_order) VALUES (?, ?, ?, ?, ?)',
      [name, slug, description, image, sort_order || 0]
    );
    res.status(201).json({ success: true, data: { id: result.insertId } });
  } catch (err) {
    next(err);
  }
};

export const updateCategory = async (req, res, next) => {
  try {
    const { name, description, sort_order, is_active } = req.body;
    const updates = [];
    const params = [];

    if (name) { updates.push('name = ?', 'slug = ?'); params.push(name, slugify(name)); }
    if (description !== undefined) { updates.push('description = ?'); params.push(description); }
    if (sort_order !== undefined) { updates.push('sort_order = ?'); params.push(sort_order); }
    if (is_active !== undefined) { updates.push('is_active = ?'); params.push(is_active === 'true'); }
    if (req.file) { updates.push('image = ?'); params.push(req.file.filename); }

    params.push(req.params.id);
    await pool.query(`UPDATE categories SET ${updates.join(', ')} WHERE id = ?`, params);
    res.json({ success: true, message: 'Category updated.' });
  } catch (err) {
    next(err);
  }
};

export const deleteCategory = async (req, res, next) => {
  try {
    await pool.query('DELETE FROM categories WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Category deleted.' });
  } catch (err) {
    next(err);
  }
};

export const adminGetCategories = async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM categories ORDER BY sort_order');
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};
