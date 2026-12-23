import { Router } from 'express';
import { verifyTicket } from '../controllers/ticket.controller.js';

/**
 * Public ticket verification routes (mounted at /api/tickets).
 * The ticket code is the secure random reference encoded in the ticket QR.
 */
const router = Router();

router.get('/verify/:ticketCode', verifyTicket);

export default router;
