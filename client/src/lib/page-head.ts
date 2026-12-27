export interface PageHeadOptions {
  /** Include public Open Graph & Twitter card image metadata. Defaults to true for public routes. */
  publicSocial?: boolean;
  /** Prevent search indexing on protected or tokenized routes. */
  noindex?: boolean;
}

export function pageHead(title: string, description: string, options: PageHeadOptions = {}) {
  const { publicSocial = true, noindex = false } = options;
  const trimmed = title.trim();
  const fullTitle =
    trimmed === 'Agree2Met' || trimmed.endsWith('| Agree2Met')
      ? trimmed
      : `${trimmed} | Agree2Met`;

  const meta: Array<Record<string, string>> = [
    { title: fullTitle },
    { name: 'description', content: description },
  ];

  if (noindex) {
    meta.push({ name: 'robots', content: 'noindex, nofollow' });
  } else if (publicSocial) {
    meta.push(
      { property: 'og:title', content: fullTitle },
      { property: 'og:description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:image', content: '/og-image.png' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: 'Agree2Met — Agreements. Made clearer.' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:image', content: '/og-image.png' },
    );
  }

  return { meta };
}
