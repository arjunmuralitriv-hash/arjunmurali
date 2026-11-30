import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/LegalPage';
import { legalDocs } from '@/content/legal';
import '@/app/styles/legal.css';

const doc = legalDocs.privacy;

export const metadata: Metadata = { title: doc.title, description: doc.intro, alternates: { canonical: '/privacy' } };

export default function Page() {
  return <LegalPage doc={doc} />;
}
