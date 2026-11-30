import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Reveals } from '@/components/motion/Reveals';
import { Badge, ButtonLink, Chapter, GridRules, delay } from '@/components/ui';
import { getProject, isPlaceholder, projects, workHref } from '@/content/projects';
import { identity } from '@/content/site';

export const dynamicParams = false;

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<'/work/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const p = getProject(slug);
  if (!p) return {};
  return {
    title: `${p.name}: ${p.descriptor}`,
    description: p.summary,
    alternates: { canonical: workHref(p.slug) },
    openGraph: { type: 'article', title: `${p.name} — ${identity.name}`, description: p.summary, url: workHref(p.slug) },
  };
}

const two = (n: number) => String(n).padStart(2, '0');

export default async function CaseStudyPage({ params }: PageProps<'/work/[slug]'>) {
  const { slug } = await params;
  const p = getProject(slug);
  if (!p) notFound();
  const i = projects.indexOf(p), total = projects.length, next = projects[(i + 1) % total];
  const facts = [
    { label: 'Industry', value: p.industry },
    { label: 'Type', value: p.type },
    // an unconfirmed status is left out rather than shown as a placeholder
    ...(isPlaceholder(p.status) ? [] : [{ label: 'Status', value: <Badge>{p.status}</Badge> }]),
  ];
  // a gallery only once real image files exist for this project
  const images = p.images.filter((im) => im.src);

  return (
    <>
      <div className="room" aria-hidden="true" />
      <div className="vignette vignette--work" aria-hidden="true" />

      <main id="main" tabIndex={-1} className="cs-page">
        {/* Opening: the name runs across the room */}
        <section className="cs-open" aria-labelledby="cs-title">
          <GridRules />
          <div className="wrap grid12 cs-open__in">
            <h1 className="display cs-open__title" id="cs-title">{p.name}</h1>
            <div className="cs-open__row">
              <Chapter value={{ n: `${two(i + 1)} / ${two(total)}`, label: 'Selected work' }} />
              <p className="lede cs-open__desc" data-reveal style={delay('.12s')}>{p.descriptor}</p>
            </div>
            <dl className="facts" data-reveal style={delay('.2s')}>
              {facts.map((f) => <div key={f.label}><dt className="label">{f.label}</dt><dd>{f.value}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className="cs-short" aria-label={`About ${p.name}`}>
          <div className="wrap grid12">
            <p className="cs-summary" data-reveal>{p.summary}</p>
            {p.challenge && (
              <div className="cs-challenge" data-reveal>
                <h2 className="label label--accent">The challenge</h2>
                <p>{p.challenge}</p>
              </div>
            )}

            <div className="cs-built-wrap">
              <h2 className="label label--accent cs-kicker">What was built</h2>
              <ol className="cs-built">
                {p.built.map((b, k) => (
                  <li key={b.title}>
                    <span className="label">{two(k + 1)}</span>
                    <h3 className="cs-built__t">{b.title}</h3>
                    <p className="cs-built__d">{b.text}</p>
                  </li>
                ))}
              </ol>
            </div>

            <div className={'cs-proof' + (p.standout ? '' : ' cs-proof--plain')}>
              {p.standout && (
                <figure className="cs-figure">
                  <p className="cs-figure__n">{p.standout.figure}</p>
                  <figcaption className="label">{p.standout.label}</figcaption>
                </figure>
              )}
              <div className="cs-notes">
                <div className="cs-stack">
                  <h2 className="label label--accent">Stack</h2>
                  <ul>{p.stack.map((s) => <li key={s}>{s}</li>)}</ul>
                </div>
                <div className="cs-method">
                  <h2 className="label label--accent">Working method</h2>
                  <p>{p.method}</p>
                </div>
              </div>
            </div>

            {images.length > 0 && (
              <ul className="cs-gallery">
                {images.map((im) => (
                  <li key={im.label} style={{ aspectRatio: im.ratio.replace(':', ' / ') }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- ratios vary per image; the frame reserves the space */}
                    <img src={im.src} alt={im.label} loading="lazy" />
                  </li>
                ))}
              </ul>
            )}

            <div className="cs-cta">
              <ButtonLink href="/#enquiry" mark>Discuss a similar project</ButtonLink>
            </div>
          </div>
        </section>

        <nav className="next" aria-labelledby="next-title">
          <div className="wrap grid12">
            <Chapter value={{ n: `${two(((i + 1) % total) + 1)} / ${two(total)}`, label: 'Next' }} hidden />
            <div className="next__main">
              <h2 className="label" id="next-title">Next project</h2>
              <Link className="display next__link" href={workHref(next.slug)}>{next.name}<span className="next__arrow" aria-hidden="true" /></Link>
              <p className="body next__desc">{next.descriptor}</p>
              <div className="next__actions">
                <ButtonLink href="/#work" variant="outline">Back to selected work</ButtonLink>
              </div>
            </div>
          </div>
        </nav>
      </main>

      <Reveals stagger />
    </>
  );
}
