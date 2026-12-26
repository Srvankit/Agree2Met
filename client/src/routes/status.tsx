import { createFileRoute } from '@tanstack/react-router';
import { StatusPage } from '@/pages/StatusPage';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/status')({
  head: () => pageHead('System status', 'Live availability and service status for Agree2Met.'),
  component: StatusPage,
});
