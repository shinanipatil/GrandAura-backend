import { Router } from 'express';
import {
  createOrder,
  getMyOrders,
  getOrderById,
  cancelOrder,
  adminGetOrders,
  updateOrderStatus,
  requestRefund,
  updateRefundStatus,
} from '../controllers/orderController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);

// Admin routes MUST be before /:id (otherwise "admin" is treated as order id)
const admin = Router();
admin.use(authorize('admin'));
admin.get('/', adminGetOrders);
admin.put('/:id/status', updateOrderStatus);
admin.put('/:id/refund', updateRefundStatus);
router.use('/admin', admin);

router.post('/', createOrder);
router.get('/my', getMyOrders);
router.get('/:id', getOrderById);
router.put('/:id/cancel', cancelOrder);
router.post('/:id/refund', requestRefund);

export default router;
