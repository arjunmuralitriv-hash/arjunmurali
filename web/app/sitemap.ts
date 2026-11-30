import type { MetadataRoute } from 'next';
import { projectListings, workHref } from '@/content/projects/listings';
import { SITE_URL } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'monthly', priority: 1 },
    ...projectListings.map((p) => ({ url: `${SITE_URL}${workHref(p.slug)}`, changeFrequency: 'monthly' as const, priority: 0.8 })),
    ...['/privacy', '/terms'].map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: 'yearly' as const, priority: 0.2 })),
  ];
}
