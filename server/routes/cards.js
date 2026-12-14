import { Router } from 'express';
import { requireAuth } from '../lib/authMiddleware.js';

export const cardsRouter = Router();

// Kanban board is strictly read-only; PCO is the single source of truth.
cardsRouter.post('/:id/move', requireAuth, (_req, res) => {
  return res.status(403).json({
    error: 'Kanban board is read-only. Please move workflow cards directly in Planning Center.',
  });
});