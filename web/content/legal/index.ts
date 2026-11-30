/** The site's legal pages. The text lives in JSON so the same source feeds the pages and the review copies in docs/legal. */
import privacy from './privacy.json';
import terms from './terms.json';

export type LegalSection = { h: string; p?: string[]; list?: string[]; after?: string[] };
export type LegalDoc = { slug: string; title: string; version: string; effective: string; draft: boolean; intro: string; sections: LegalSection[] };

export const legalDocs: Record<'privacy' | 'terms', LegalDoc> = { privacy, terms };
export const legalLinks = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
] as const;
