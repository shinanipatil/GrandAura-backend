import { Router } from 'express';
import {
  getCategories,
  getDishes,
  getDishById,
  adminGetDishes,
  createDish,
  updateDish,
  deleteDish,
  createCategory,
  updateCategory,
  deleteCategory,
  adminGetCategories,
} from '../controllers/menuController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';

const router = Router();

// Public
router.get('/categories', getCategories);
router.get('/dishes', getDishes);
router.get('/dishes/:id', getDishById);

// Admin
const admin = Router();
admin.use(authenticate, authorize('admin'));

admin.get('/categories', adminGetCategories);
admin.post('/categories', (req, res, next) => { req.uploadType = 'categories'; next(); }, upload.single('image'), createCategory);
admin.put('/categories/:id', (req, res, next) => { req.uploadType = 'categories'; next(); }, upload.single('image'), updateCategory);
admin.delete('/categories/:id', deleteCategory);

admin.get('/dishes', adminGetDishes);
admin.post('/dishes', (req, res, next) => { req.uploadType = 'dishes'; next(); }, upload.single('image'), createDish);
admin.put('/dishes/:id', (req, res, next) => { req.uploadType = 'dishes'; next(); }, upload.single('image'), updateDish);
admin.delete('/dishes/:id', deleteDish);

router.use('/admin', admin);

export default router;
