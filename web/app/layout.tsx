import type { Metadata, Viewport } from 'next';
import { fontVariables } from './fonts';
import './styles/site.css';
import './styles/motion.css';
import './styles/story.css';
import './styles/case-study.css';
import { MotionRoot } from '@/components/motion/MotionRoot';
import { SkipLink } from '@/components/navigation/SkipLink';
import { Header } from '@/components/navigation/Header';
import { Footer } from '@/components/navigation/Footer';
import { identity } from '@/content/site';
import { SITE_URL, robotsMeta } from '@/lib/site';
import { SpeedInsights } from '@vercel/speed-insights/next';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${identity.name} — Digital strategist & full-stack solutions architect`,
    template: `%s — ${identity.name}`,
  },
  description: 'Independent digital strategist and full-stack solutions architect working across strategy, engineering and creative technology.',
  robots: robotsMeta,
  openGraph: { type: 'website', siteName: identity.name, locale: 'en_GB' },
  alternates: { canonical: '/' },
};

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#060A14',
};

/* Runs before first paint: marks the document as scripted (the stylesheet only hides reveal targets under .js),
   and lets ?accent=vermilion compare the alternative accent. */
const boot = `(function(d){d.classList.add('js');try{if(new URLSearchParams(location.search).get('accent')==='vermilion')d.setAttribute('data-accent','vermilion');}catch(e){}})(document.documentElement);`;

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
      </head>
      <body>
        <SkipLink />
        <Header />
        {children}
        <Footer />
        <MotionRoot />
        <SpeedInsights />
      </body>
    </html>
  );
}
