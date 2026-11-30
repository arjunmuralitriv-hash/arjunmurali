/** The closing spread on every page: a last call, an index, the colophon, and the name set as large as the page allows. */
import Link from 'next/link';
import { Chapter, RichText, delay } from '@/components/ui';
import { SectionLink } from '@/components/navigation/SectionLink';
import { projectListings, workHref } from '@/content/projects/listings';
import { legalLinks } from '@/content/legal';
import { contact, cta, footer, identity, sectionNav } from '@/content/site';

export function Footer() {
  return (
    <footer className="site-footer" id="colophon" aria-labelledby="footer-call">
      <div className="wrap">
        <div className="footer__top grid12">
          <Chapter value={footer.chapter} reveal />
          <div className="footer__lead">
            <h2 className="display footer__call" id="footer-call"><RichText value={footer.call} /></h2>
            <p className="body footer__note" data-reveal style={delay('.1s')}>{footer.note}</p>
          </div>
          <div className="footer__actions" data-reveal style={delay('.18s')}>
            <SectionLink section="enquiry" className="btn btn--default">{cta.primary} <span className="btn__mark" aria-hidden="true" /></SectionLink>
            <a className="btn btn--outline" href="#top">{footer.backToTop}</a>
          </div>
        </div>

        <div className="footer__grid grid12">
          <nav className="footer__col" aria-label="Sections" data-reveal>
            <h3 className="label label--accent">{footer.columns.index}</h3>
            <ul>
              {sectionNav.map((s, i) => (
                <li key={s.id}><SectionLink section={s.id}><b>{String(i + 1).padStart(2, '0')}</b>{s.index}</SectionLink></li>
              ))}
            </ul>
          </nav>
          <nav className="footer__col" aria-label="Selected work" data-reveal style={delay('.06s')}>
            <h3 className="label label--accent">{footer.columns.work}</h3>
            <ul>
              {projectListings.map((p) => (
                <li key={p.slug}><Link href={workHref(p.slug)}><b>{p.n}</b>{p.name}</Link></li>
              ))}
            </ul>
          </nav>
          <div className="footer__col" data-reveal style={delay('.12s')}>
            <h3 className="label label--accent">{footer.columns.contact}</h3>
            <ul>
              <li><span className="footer__ph">{contact.email}</span></li>
              <li><span className="footer__ph">{contact.linkedIn}</span></li>
              <li><SectionLink section="enquiry">{contact.enquiryLabel}</SectionLink></li>
            </ul>
          </div>
          <div className="footer__col footer__col--wide" data-reveal style={delay('.18s')}>
            <h3 className="label label--accent">{footer.columns.colophon}</h3>
            <dl className="footer__colophon">
              {footer.colophon.map((c) => <div key={c.term}><dt>{c.term}</dt><dd>{c.detail}</dd></div>)}
            </dl>
          </div>
        </div>
      </div>

      <div className="footer__mark footer__mark--logo" aria-hidden="true" data-reveal />

      <div className="wrap footer__base">
        <p className="label">{identity.copyright}</p>
        <p className="label footer__motto">{identity.motto}</p>
        <p className="label">{identity.position}</p>
        <nav className="label footer__legal" aria-label="Legal">{legalLinks.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}</nav>
      </div>
    </footer>
  );
}
