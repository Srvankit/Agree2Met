import { Router } from 'express';
import { aiController } from '../controllers/ai.controller.js';
import { authenticate, requireOrgMember, requireRole } from '../middlewares/auth.middleware.js';

export const aiRouter = Router();

aiRouter.use(authenticate, requireOrgMember);

aiRouter.post('/draft-clause', requireRole(['OWNER', 'ADMIN', 'MEMBER']), (req, res, next) => aiController.draftClause(req, res, next));
aiRouter.post('/explain-clause', (req, res, next) => aiController.explainClause(req, res, next));
aiRouter.post('/summarize', (req, res, next) => aiController.summarize(req, res, next));
aiRouter.post('/review-risks', (req, res, next) => aiController.reviewRisks(req, res, next));
aiRouter.post('/chat', (req, res, next) => aiController.chat(req, res, next));

aiRouter.get('/conversations', (req, res, next) => aiController.listConversations(req, res, next));
aiRouter.get('/conversations/:id', (req, res, next) => aiController.getConversation(req, res, next));
aiRouter.patch('/conversations/:id', (req, res, next) => aiController.renameConversation(req, res, next));
aiRouter.delete('/conversations/:id', (req, res, next) => aiController.deleteConversation(req, res, next));
aiRouter.post('/messages/:id/feedback', (req, res, next) => aiController.submitFeedback(req, res, next));
