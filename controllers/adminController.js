import pool from '../config/db.js';
import { getPagination, paginatedResponse } from '../utils/pagination.js';

export const getDashboardStats = async (req, res, next) => {
  try {
    const [[customers]] = await pool.query("SELECT COUNT(*) as total FROM users WHERE role_id = 1");
    const [[orders]] = await pool.query('SELECT COUNT(*) as total FROM orders');
    const [[revenue]] = await pool.query(
      "SELECT COALESCE(SUM(total), 0) as total FROM orders WHERE status = 'delivered'"
    );
    const [[reservations]] = await pool.query('SELECT COUNT(*) as total FROM reservations');
    const [popularDishes] = await pool.query(
      `SELECT d.name, SUM(oi.quantity) as total_ordered
       FROM order_items oi JOIN dishes d ON oi.dish_id = d.id
       GROUP BY d.id ORDER BY total_ordered DESC LIMIT 5`
    );
    const [recentOrders] = await pool.query(
      `SELECT o.*, u.first_name, u.last_name FROM orders o
       JOIN users u ON o.user_id = u.id ORDER BY o.created_at DESC LIMIT 5`
    );

    res.json({
      success: true,
      data: {
        total_customers: customers.total,
        total_orders: orders.total,
        total_revenue: parseFloat(revenue.total),
        total_reservations: reservations.total,
        popular_dishes: popularDishes,
        recent_orders: recentOrders,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const getCustomers = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { search, status } = req.query;

    let where = 'WHERE u.role_id = 1';
    const params = [];
    if (search) {
      where += ' AND (u.email LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (status) { where += ' AND u.status = ?'; params.push(status); }

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM users u ${where}`, params);
    const [rows] = await pool.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.status, u.created_at,
        (SELECT COUNT(*) FROM orders WHERE user_id = u.id) as order_count,
        (SELECT COUNT(*) FROM reservations WHERE user_id = u.id) as reservation_count
       FROM users u ${where} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json(paginatedResponse(rows, total, page, limit));
  } catch (err) {
    next(err);
  }
};

export const updateCustomerStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    await pool.query('UPDATE users SET status = ? WHERE id = ? AND role_id = 1', [status, req.params.id]);
    res.json({ success: true, message: 'Customer status updated.' });
  } catch (err) {
    next(err);
  }
};

export const getCustomerActivity = async (req, res, next) => {
  try {
    const userId = req.params.id;
    const [orders] = await pool.query(
      'SELECT id, order_number, total, status, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 10',
      [userId]
    );
    const [reservations] = await pool.query(
      'SELECT id, reservation_date, reservation_time, guests, status FROM reservations WHERE user_id = ? ORDER BY reservation_date DESC LIMIT 10',
      [userId]
    );
    res.json({ success: true, data: { orders, reservations } });
  } catch (err) {
    next(err);
  }
};
