import { Router, Request, Response } from 'express';
import { enqueueTransactionalEmail } from '../src/queues/index.js';
import { emailService } from '../src/services/email.service.js';
import { sendSuccess, sendError } from '../src/utils/response.js';
import { assertIsolatedTestEnvironment } from './test-guard.js';

const router = Router();

export async function handleDevTestEmail(req: Request, res: Response): Promise<void> {
  if (process.env.NODE_ENV !== 'test') {
    sendError(res, 'NOT_FOUND', 'Cannot POST /api/v1/dev/test-email', 404);
    return;
  }
  assertIsolatedTestEnvironment('dev-test-email-route', process.env);

  const { to = 'test.recipient@example.com', subject = 'Agree2Met Verification Email Test' } =
    req.body || {};

  const html = emailService.getBaseHtmlTemplate(
    'Phase 1 Test Notification',
    `
    <p>Hello,</p>
    <p>This is a real test email generated during Phase 1 foundation verification.</p>
    <p>Queue: <strong>transactional-email-queue</strong></p>
    <p>Timestamp: <code>${new Date().toISOString()}</code></p>
    <p><a href="http://localhost:5173" class="button">Visit Agree2Met Platform</a></p>
    `,
  );

  const job = await enqueueTransactionalEmail({
    to,
    subject,
    html,
    text: `Hello, this is a real test email generated during Phase 1 foundation verification at ${new Date().toISOString()}.`,
  });

  sendSuccess(
    res,
    {
      jobId: job.id,
      queue: 'transactional-email-queue',
      to,
      subject,
      enqueuedAt: new Date().toISOString(),
    },
    'Test email successfully enqueued for delivery.',
    200,
  );
}

// Test-only route excluded from production builds (tsconfig.build.json)
router.post('/dev/test-email', handleDevTestEmail);

export const devRoutes = router;
