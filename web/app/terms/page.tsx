import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/LegalPage';
import { legalDocs } from '@/content/legal';
import '@/app/styles/legal.css';

const doc = legalDocs.terms;

export const metadata: Metadata = { title: doc.title, description: doc.intro, alternates: { canonical: '/terms' } };

export default function Page() {
  return <LegalPage doc={doc} />;
}
