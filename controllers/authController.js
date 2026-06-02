import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pool from '../config/db.js';
import {
  generateAccessToken,
  generateRefreshToken,
  generateResetToken,
} from '../utils/tokens.js';

export const register = async (req, res, next) => {
  try {
    const { email, password, first_name, last_name, phone } = req.body;

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length) {
      return res.status(409).json({ success: false, message: 'Email already registered.' });
    }

    const hashed = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users (role_id, email, password, first_name, last_name, phone)
       VALUES (1, ?, ?, ?, ?, ?)`,
      [email, hashed, first_name, last_name, phone || null]
    );

    const userId = result.insertId;
    const accessToken = generateAccessToken(userId);
    const refreshToken = generateRefreshToken(userId);

    await pool.query('UPDATE users SET refresh_token = ? WHERE id = ?', [refreshToken, userId]);

    const [users] = await pool.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.phone, r.name as role
       FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ?`,
      [userId]
    );

    res.status(201).json({
      success: true,
      message: 'Registration successful.',
      data: { user: users[0], accessToken, refreshToken },
    });
  } catch (err) {
    next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const [users] = await pool.query(
      `SELECT u.*, r.name as role FROM users u JOIN roles r ON u.role_id = r.id WHERE u.email = ?`,
      [email]
    );

    if (!users.length) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const user = users[0];
    if (user.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Account is not active.' });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const accessToken = generateAccessToken(user.id);
    const refreshToken = generateRefreshToken(user.id);
    await pool.query('UPDATE users SET refresh_token = ? WHERE id = ?', [refreshToken, user.id]);

    const { password: _, refresh_token: __, reset_token, reset_token_expires, ...safeUser } = user;

    res.json({
      success: true,
      message: 'Login successful.',
      data: {
        user: {
          id: safeUser.id,
          email: safeUser.email,
          first_name: safeUser.first_name,
          last_name: safeUser.last_name,
          phone: safeUser.phone,
          profile_image: safeUser.profile_image,
          role: safeUser.role,
        },
        accessToken,
        refreshToken,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const logout = async (req, res, next) => {
  try {
    await pool.query('UPDATE users SET refresh_token = NULL WHERE id = ?', [req.user.id]);
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
};

export const refreshToken = async (req, res, next) => {
  try {
    const { refreshToken: token } = req.body;
    if (!token) {
      return res.status(400).json({ success: false, message: 'Refresh token required.' });
    }

    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const [users] = await pool.query(
      'SELECT id, refresh_token, status FROM users WHERE id = ?',
      [decoded.userId]
    );

    if (!users.length || users[0].refresh_token !== token || users[0].status !== 'active') {
      return res.status(401).json({ success: false, message: 'Invalid refresh token.' });
    }

    const accessToken = generateAccessToken(decoded.userId);
    const newRefresh = generateRefreshToken(decoded.userId);
    await pool.query('UPDATE users SET refresh_token = ? WHERE id = ?', [newRefresh, decoded.userId]);

    res.json({ success: true, data: { accessToken, refreshToken: newRefresh } });
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid refresh token.' });
  }
};

export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    const [users] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);

    if (users.length) {
      const token = generateResetToken();
      const expires = new Date(Date.now() + 3600000);
      await pool.query(
        'UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE id = ?',
        [token, expires, users[0].id]
      );
      // In production: send email with reset link
      if (process.env.NODE_ENV !== 'production') {
        return res.json({
          success: true,
          message: 'If email exists, reset link sent.',
          dev_reset_token: token,
        });
      }
    }

    res.json({ success: true, message: 'If email exists, reset link sent.' });
  } catch (err) {
    next(err);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;
    const [users] = await pool.query(
      'SELECT id FROM users WHERE reset_token = ? AND reset_token_expires > NOW()',
      [token]
    );

    if (!users.length) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }

    const hashed = await bcrypt.hash(password, 10);
    await pool.query(
      'UPDATE users SET password = ?, reset_token = NULL, reset_token_expires = NULL WHERE id = ?',
      [hashed, users[0].id]
    );

    res.json({ success: true, message: 'Password reset successful.' });
  } catch (err) {
    next(err);
  }
};

export const getMe = async (req, res) => {
  res.json({ success: true, data: req.user });
};

export const changePassword = async (req, res, next) => {
  try {
    const { current_password, new_password } = req.body;
    const [users] = await pool.query('SELECT password FROM users WHERE id = ?', [req.user.id]);

    const valid = await bcrypt.compare(current_password, users[0].password);
    if (!valid) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const hashed = await bcrypt.hash(new_password, 10);
    await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashed, req.user.id]);

    res.json({ success: true, message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
};
