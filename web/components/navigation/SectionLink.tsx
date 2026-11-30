'use client';

/** A link to a home-page section: an in-page anchor on the home page, a link back to the home page elsewhere. */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<'a'>, 'href'> & { section: string };

export function SectionLink({ section, ...rest }: Props) {
  const home = usePathname() === '/';
  return home ? <a href={`#${section}`} {...rest} /> : <Link href={section === 'top' ? '/' : `/#${section}`} {...rest} />;
}
