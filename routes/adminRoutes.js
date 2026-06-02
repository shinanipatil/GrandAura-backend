import { Router } from 'express';
import {
  getDashboardStats,
  getCustomers,
  updateCustomerStatus,
  getCustomerActivity,
} from '../controllers/adminController.js';
import { adminGetOrders, updateOrderStatus, updateRefundStatus } from '../controllers/orderController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.use(authenticate, authorize('admin'));

router.get('/dashboard', getDashboardStats);
router.get('/customers', getCustomers);
router.put('/customers/:id/status', updateCustomerStatus);
router.get('/customers/:id/activity', getCustomerActivity);

// Orders (dedicated path — avoids /api/orders/:id catching "admin")
router.get('/orders', adminGetOrders);
router.put('/orders/:id/status', updateOrderStatus);
router.put('/orders/:id/refund', updateRefundStatus);

export default router;
