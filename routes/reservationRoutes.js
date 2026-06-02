import { Router } from 'express';
import {
  createReservation,
  getMyReservations,
  updateReservation,
  cancelReservation,
  adminGetReservations,
  assignTableToReservation,
  updateReservationStatus,
  getTables,
  createTable,
  updateTable,
  deleteTable,
} from '../controllers/reservationController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.post('/', authenticate, createReservation);
router.get('/my', authenticate, getMyReservations);
router.put('/:id', authenticate, updateReservation);
router.delete('/:id', authenticate, cancelReservation);

const admin = Router();
admin.use(authenticate, authorize('admin'));

// Static paths first (before /:id)
admin.get('/tables', getTables);
admin.post('/tables', createTable);
admin.put('/tables/:tableId', updateTable);
admin.delete('/tables/:tableId', deleteTable);

admin.get('/', adminGetReservations);
admin.put('/:id/assign-table', assignTableToReservation);
admin.put('/:id/status', updateReservationStatus);

router.use('/admin', admin);

export default router;
