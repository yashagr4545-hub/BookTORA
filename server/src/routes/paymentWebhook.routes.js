import express, { Router } from 'express';
import { handleStripeWebhook } from '../controllers/payment.controller.js';

/**
 * Stripe webhook router. Uses express.raw so signature verification runs on
 * the exact bytes Stripe signed. Mounted in app.js BEFORE express.json().
 */
const router = Router();

router.post('/', express.raw({ type: 'application/json', limit: '1mb' }), handleStripeWebhook);

export default router;
