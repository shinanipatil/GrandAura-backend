import { Router } from 'express';
import { body } from 'express-validator';
import {
  getServices,
  getServiceBySlug,
  createEventBooking,
  submitContact,
  getReviews,
  adminGetEventBookings,
  updateEventBooking,
  adminGetContacts,
  createService,
  updateService,
} from '../controllers/serviceController.js';
import { authenticate, authorize, optionalAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.get('/services', getServices);
router.get('/services/:slug', getServiceBySlug);
router.get('/reviews', getReviews);
router.post(
  '/contact',
  [body('name').notEmpty(), body('email').isEmail(), body('message').notEmpty()],
  validate,
  submitContact
);
router.post(
  '/event-bookings',
  optionalAuth,
  [body('name').notEmpty(), body('email').isEmail(), body('phone').notEmpty()],
  validate,
  createEventBooking
);

const admin = Router();
admin.use(authenticate, authorize('admin'));
admin.get('/event-bookings', adminGetEventBookings);
admin.put('/event-bookings/:id', updateEventBooking);
admin.get('/contacts', adminGetContacts);
admin.post('/services', createService);
admin.put('/services/:id', updateService);

router.use('/admin', admin);

export default router;
