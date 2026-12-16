import { createFileRoute } from '@tanstack/react-router';
import { Landing } from '@/pages/Landing';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/')({
  head: () =>
    pageHead(
      'Agree2Met · Digital agreements & signing workflows',
      'Draft, collaborate on, electronically sign, and track agreements with tamper-evident audit trails and private document storage.',
    ),
  component: () => <Landing />,
});
