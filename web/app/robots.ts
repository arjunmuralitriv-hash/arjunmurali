import type { MetadataRoute } from 'next';
import { SITE_IS_PUBLIC, SITE_URL } from '@/lib/site';

/** While SITE_IS_PUBLIC is false (placeholders, unconfirmed logo permissions), nothing may be crawled. */
export default function robots(): MetadataRoute.Robots {
  if (!SITE_IS_PUBLIC) return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/' }, sitemap: `${SITE_URL}/sitemap.xml` };
}
