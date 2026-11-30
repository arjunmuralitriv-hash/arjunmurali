'use client';

/**
 * The floating glass header with the primary navigation. On a phone the navigation is a disclosure (Menu / Close),
 * closed by Escape, by choosing a link, or by navigating. The bar turns solid once the page leaves the top.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cta, identity, sectionNav } from '@/content/site';
import { Mark } from '@/components/ui/Mark';

export function Header() {
  const pathname = usePathname();
  const home = pathname === '/';
  const onWork = pathname.startsWith('/work/');
  const [open, setOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  // on the home page sections are in-page anchors; elsewhere they lead back to the home page
  const to = (id: string) => (home ? `#${id}` : `/#${id}`);

  const stick = useCallback(() => {
    headerRef.current?.classList.toggle('is-stuck', open || scrollY > 24);
  }, [open]);

  useEffect(() => {
    stick();
    addEventListener('scroll', stick, { passive: true });
    return () => removeEventListener('scroll', stick);
  }, [stick]);

  // a new page closes the menu
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) { setShownPath(pathname); setOpen(false); }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const closeOnLink = (e: React.MouseEvent) => { if (e.target instanceof Element && e.target.closest('a')) setOpen(false); };

  return (
    <header className="site-header" id="top" ref={headerRef}>
      <div className="wrap site-header__in">
        {home
          ? <a className="wordmark" href="#top" aria-label={`${identity.name} — home`}><Mark className="wordmark__mark" /></a>
          : <Link className="wordmark" href="/" aria-label={`${identity.name} — home`}><Mark className="wordmark__mark" /></Link>}

        <nav className={'nav' + (open ? ' is-open' : '')} id="primary-nav" aria-label="Primary" onClick={closeOnLink}>
          <ul className="nav__list">
            {sectionNav.map((s) => (
              <li key={s.id}>
                {home
                  ? <a className="nav__link" href={to(s.id)}>{s.label}</a>
                  : <Link className="nav__link" href={to(s.id)} aria-current={onWork && s.id === 'work' ? 'true' : undefined}>{s.label}</Link>}
              </li>
            ))}
          </ul>
        </nav>

        <div className="header-actions">
          {home
            ? <a className="btn btn--outline btn--sm" href="#enquiry">{cta.primary}</a>
            : <Link className="btn btn--outline btn--sm" href="/#enquiry">{cta.primary}</Link>}
          <button ref={btnRef} className="btn btn--outline btn--sm menu-btn" type="button" aria-expanded={open} aria-controls="primary-nav" onClick={() => setOpen((o) => !o)}>
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
      </div>
    </header>
  );
}
