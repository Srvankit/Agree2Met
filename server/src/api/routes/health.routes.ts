import { Router } from 'express';
import {
  healthCheckController,
  livenessController,
  readinessController,
} from '../controllers/health.controller.js';

const router = Router();

// GET /api/v1/health (and /health)
router.get('/health/live', livenessController);
router.get('/health/ready', readinessController);
router.get('/health', healthCheckController);

export const healthRoutes = router;
