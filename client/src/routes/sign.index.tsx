import { createFileRoute } from '@tanstack/react-router';
import { Signing } from '@/pages/Signing';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/sign/')({
  head: () => pageHead('Electronic signing', 'Review, consent and sign an agreement with Agree2Met.'),
  component: Page,
});

function Page() {
  return <Signing />;
}
