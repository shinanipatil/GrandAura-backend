import { Router } from 'express';
import { updateProfile, getDashboardStats } from '../controllers/userController.js';
import { authenticate } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';

const router = Router();

router.use(authenticate);

router.get('/dashboard', getDashboardStats);
router.put('/profile', (req, res, next) => { req.uploadType = 'profiles'; next(); }, upload.single('profile_image'), updateProfile);

export default router;
