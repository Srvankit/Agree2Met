import { createFileRoute } from '@tanstack/react-router';
import { AcceptInvitation } from '@/pages/AcceptInvitation';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/accept-invitation')({
  head: () => pageHead('Accept invitation', 'Accept your organization invitation on Agree2Met.'),
  component: AcceptInvitation,
});
