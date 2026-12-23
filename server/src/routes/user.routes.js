import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema, changePasswordSchema } from '../validators/user.validator.js';
import { getMe, getStats, updateMe, changePassword } from '../controllers/user.controller.js';

const router = Router();

router.use(authenticate);

router.get('/me', getMe);
router.get('/me/stats', getStats);
router.patch('/me', validate({ body: updateProfileSchema }), updateMe);
router.patch('/me/password', validate({ body: changePasswordSchema }), changePassword);

export default router;
