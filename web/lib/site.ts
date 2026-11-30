/**
 * Site-wide switches.
 *
 * SITE_IS_PUBLIC stays false while the build still carries placeholders ([status], [email], [LinkedIn],
 * "To be supplied" notes) and client logos whose publication permission is not yet confirmed.
 * While it is false, robots.txt disallows all crawling and every page is marked noindex, nofollow.
 * Flip it to true only when those are resolved.
 */
export const SITE_IS_PUBLIC = false;

/** The canonical origin. Set NEXT_PUBLIC_SITE_URL in the deployment environment. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');

export const robotsMeta = SITE_IS_PUBLIC
  ? { index: true, follow: true }
  : { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } };
