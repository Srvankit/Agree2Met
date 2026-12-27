import { createFileRoute } from '@tanstack/react-router';
import { Signing } from '@/pages/Signing';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/sign/')({
  head: () => {
    const h = pageHead('Electronic signing', 'Review, consent and sign an agreement with Agree2Met.', { publicSocial: false });
    return { ...h, meta: [...(h.meta || []), { name: 'robots', content: 'noindex, nofollow' }] };
  },
  component: Page,
});

function Page() {
  return <Signing />;
}
