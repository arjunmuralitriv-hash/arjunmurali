/** Small presentational pieces shared by every page. */
import Link from 'next/link';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import type { Chapter as ChapterData, Rich } from '@/content/types';

/** A reveal delay, as the --d custom property the stylesheet reads. */
export const delay = (d: string): CSSProperties => ({ '--d': d }) as Record<string, string> as CSSProperties;

/** Inline rich text: plain runs, and runs set in the softer tone. */
export function RichText({ value }: { value: Rich }) {
  return <>{value.map((r, i) => (typeof r === 'string' ? r : <span key={i} className="soft">{r.soft}</span>))}</>;
}

/** The chapter mark: a numeral hung in the margin beside its section. */
export function Chapter({ value, className, hidden, style, reveal }: { value: ChapterData; className?: string; hidden?: boolean; style?: CSSProperties; reveal?: boolean }) {
  return (
    <p className={'chapter' + (className ? ' ' + className : '')} aria-hidden={hidden || undefined} style={style} data-reveal={reveal ? '' : undefined}>
      <span className="chapter__n">{value.n}</span>
      <span className="chapter__t">{value.label}</span>
    </p>
  );
}

type Variant = 'default' | 'outline';
const btnClass = (variant: Variant, size?: 'sm', extra?: string) => ['btn', `btn--${variant}`, size === 'sm' && 'btn--sm', extra].filter(Boolean).join(' ');

/** A button-styled link. `mark` adds the short rule that lengthens on hover (primary actions). Internal routes use next/link. */
export function ButtonLink({ href, variant = 'default', size, mark, className, children, ...rest }: Omit<ComponentProps<'a'>, 'href'> & { href: string; variant?: Variant; size?: 'sm'; mark?: boolean }) {
  const body = <>{children}{mark && <>{' '}<span className="btn__mark" aria-hidden="true" /></>}</>;
  const cls = btnClass(variant, size, className);
  return href.startsWith('/') ? <Link href={href} className={cls} {...rest}>{body}</Link> : <a href={href} className={cls} {...rest}>{body}</a>;
}

export function Button({ variant = 'default', size, mark, className, children, ...rest }: ComponentProps<'button'> & { variant?: Variant; size?: 'sm'; mark?: boolean }) {
  return <button className={btnClass(variant, size, className)} {...rest}>{children}{mark && <>{' '}<span className="btn__mark" aria-hidden="true" /></>}</button>;
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={'badge' + (className ? ' ' + className : '')}>{children}</span>;
}

/** The vertical rules behind a full-height opening. */
export function GridRules() {
  return (
    <div className="hero__rules" aria-hidden="true">
      <div className="wrap grid12 rules"><span /><span /><span /><span /></div>
    </div>
  );
}
