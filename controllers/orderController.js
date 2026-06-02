import pool from '../config/db.js';
import { getPagination, paginatedResponse } from '../utils/pagination.js';
import { generateOrderNumber } from '../utils/tokens.js';

export const createOrder = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { items, delivery_address, notes } = req.body;
    if (!items?.length) {
      return res.status(400).json({ success: false, message: 'Order must contain items.' });
    }

    await conn.beginTransaction();

    let subtotal = 0;
    const orderItems = [];

    for (const item of items) {
      const [dishes] = await conn.query(
        'SELECT id, name, price, is_available FROM dishes WHERE id = ?',
        [item.dish_id]
      );
      if (!dishes.length || !dishes[0].is_available) {
        await conn.rollback();
        return res.status(400).json({ success: false, message: `Dish ${item.dish_id} unavailable.` });
      }
      const qty = item.quantity || 1;
      const lineTotal = dishes[0].price * qty;
      subtotal += parseFloat(lineTotal);
      orderItems.push({ dish_id: dishes[0].id, quantity: qty, unit_price: dishes[0].price, total_price: lineTotal });
    }

    const tax = subtotal * 0.05;
    const delivery_fee = delivery_address ? 49 : 0;
    const total = subtotal + tax + delivery_fee;
    const orderNumber = generateOrderNumber();

    const [orderResult] = await conn.query(
      `INSERT INTO orders (user_id, order_number, subtotal, tax, delivery_fee, total, delivery_address, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, orderNumber, subtotal, tax, delivery_fee, total, delivery_address, notes]
    );

    for (const oi of orderItems) {
      await conn.query(
        'INSERT INTO order_items (order_id, dish_id, quantity, unit_price, total_price) VALUES (?, ?, ?, ?, ?)',
        [orderResult.insertId, oi.dish_id, oi.quantity, oi.unit_price, oi.total_price]
      );
    }

    await conn.query(
      'INSERT INTO payments (order_id, amount, status) VALUES (?, ?, ?)',
      [orderResult.insertId, total, 'pending']
    );

    await conn.commit();

    res.status(201).json({
      success: true,
      message: 'Order placed successfully.',
      data: { order_id: orderResult.insertId, order_number: orderNumber, total },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

export const getMyOrders = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { status } = req.query;

    let where = 'WHERE o.user_id = ?';
    const params = [req.user.id];
    if (status) { where += ' AND o.status = ?'; params.push(status); }

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM orders o ${where}`, params);
    const [orders] = await pool.query(
      `SELECT o.* FROM orders o ${where} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    for (const order of orders) {
      const [items] = await pool.query(
        `SELECT oi.*, d.name as dish_name, d.image FROM order_items oi
         JOIN dishes d ON oi.dish_id = d.id WHERE oi.order_id = ?`,
        [order.id]
      );
      order.items = items;
    }

    res.json(paginatedResponse(orders, total, page, limit));
  } catch (err) {
    next(err);
  }
};

export const getOrderById = async (req, res, next) => {
  try {
    const [orders] = await pool.query('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!orders.length) return res.status(404).json({ success: false, message: 'Order not found.' });

    if (req.user.role !== 'admin' && orders[0].user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const [items] = await pool.query(
      `SELECT oi.*, d.name as dish_name FROM order_items oi JOIN dishes d ON oi.dish_id = d.id WHERE oi.order_id = ?`,
      [req.params.id]
    );

    res.json({ success: true, data: { ...orders[0], items } });
  } catch (err) {
    next(err);
  }
};

export const cancelOrder = async (req, res, next) => {
  try {
    const [orders] = await pool.query(
      'SELECT * FROM orders WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!orders.length) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (!['pending', 'confirmed'].includes(orders[0].status)) {
      return res.status(400).json({ success: false, message: 'Cannot cancel this order.' });
    }

    await pool.query('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', req.params.id]);
    res.json({ success: true, message: 'Order cancelled.' });
  } catch (err) {
    next(err);
  }
};

// Admin
export const adminGetOrders = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { status, search } = req.query;

    let where = 'WHERE 1=1';
    const params = [];
    if (status) { where += ' AND o.status = ?'; params.push(status); }
    if (search) {
      where += ' AND (o.order_number LIKE ? OR u.email LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM orders o JOIN users u ON o.user_id = u.id ${where}`,
      params
    );
    const [orders] = await pool.query(
      `SELECT o.*, u.first_name, u.last_name, u.email FROM orders o
       JOIN users u ON o.user_id = u.id ${where}
       ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json(paginatedResponse(orders, total, page, limit));
  } catch (err) {
    next(err);
  }
};

export const updateOrderStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const valid = ['pending', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled'];
    if (!valid.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status.' });
    }

    await pool.query('UPDATE orders SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json({ success: true, message: 'Order status updated.' });
  } catch (err) {
    next(err);
  }
};

export const requestRefund = async (req, res, next) => {
  try {
    await pool.query(
      'UPDATE orders SET refund_requested = TRUE, refund_status = ? WHERE id = ? AND user_id = ?',
      ['pending', req.params.id, req.user.id]
    );
    res.json({ success: true, message: 'Refund request submitted.' });
  } catch (err) {
    next(err);
  }
};

export const updateRefundStatus = async (req, res, next) => {
  try {
    const { refund_status } = req.body;
    await pool.query('UPDATE orders SET refund_status = ? WHERE id = ?', [refund_status, req.params.id]);
    res.json({ success: true, message: 'Refund status updated.' });
  } catch (err) {
    next(err);
  }
};
