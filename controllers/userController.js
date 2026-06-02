import pool from '../config/db.js';
import { getUploadUrl } from '../middleware/upload.js';

export const updateProfile = async (req, res, next) => {
  try {
    const { first_name, last_name, phone, address } = req.body;
    let profile_image = req.user.profile_image;

    if (req.file) {
      profile_image = getUploadUrl(req.file.filename, 'profiles');
    }

    await pool.query(
      `UPDATE users SET first_name = ?, last_name = ?, phone = ?, address = ?, profile_image = COALESCE(?, profile_image)
       WHERE id = ?`,
      [first_name, last_name, phone, address, profile_image, req.user.id]
    );

    const [users] = await pool.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.address, u.profile_image, r.name as role
       FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ?`,
      [req.user.id]
    );

    res.json({ success: true, message: 'Profile updated.', data: users[0] });
  } catch (err) {
    next(err);
  }
};

export const getDashboardStats = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const [[orders]] = await pool.query(
      'SELECT COUNT(*) as total FROM orders WHERE user_id = ?',
      [userId]
    );
    const [[reservations]] = await pool.query(
      'SELECT COUNT(*) as total FROM reservations WHERE user_id = ?',
      [userId]
    );
    const [[pendingOrders]] = await pool.query(
      `SELECT COUNT(*) as total FROM orders WHERE user_id = ? AND status IN ('pending','confirmed','preparing','out_for_delivery')`,
      [userId]
    );
    const [[upcomingRes]] = await pool.query(
      `SELECT COUNT(*) as total FROM reservations WHERE user_id = ? AND reservation_date >= CURDATE() AND status IN ('pending','approved')`,
      [userId]
    );

    res.json({
      success: true,
      data: {
        total_orders: orders.total,
        total_reservations: reservations.total,
        active_orders: pendingOrders.total,
        upcoming_reservations: upcomingRes.total,
      },
    });
  } catch (err) {
    next(err);
  }
};
