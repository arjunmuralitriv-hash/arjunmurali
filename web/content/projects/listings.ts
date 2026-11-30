/** A project as it appears in the Selected Work list on the home page and in the footer. */
export interface ProjectListing {
  readonly slug: string;
  readonly n: string;
  readonly name: string;
  /** The one-line description shown in the home list. */
  readonly summary: string;
  /** Publication status. A placeholder until confirmed. */
  readonly status: string;
  /** The project's mark, formed in dust by the scene. Publication permission is not yet confirmed. */
  readonly logo?: string;
  /** "x,y,w,h" as fractions of the logo image: keep only the project's own mark out of a shared sheet. */
  readonly crop?: string;
}

export const projectListings: readonly ProjectListing[] = [
  { slug: 'avvvs', n: '01', name: 'AVVVS', summary: 'Ayurveda and healthcare digital ecosystem', status: '[status]', logo: '/assets/logos/avvvs-sheet.svg', crop: '0.11,0.18,0.39,0.32' },
  { slug: 'gloveda-herbals', n: '02', name: 'Gloveda Herbals', summary: 'D2C skincare and digital brand experience', status: '[status]', logo: '/assets/logos/gloveda-herbals.png' },
  { slug: 'latest-printing-erp', n: '03', name: 'Latest Printing & Publishing', summary: 'ERP and operational coordination', status: '[status]', logo: '/assets/logos/latest-printing-erp.png' },
  { slug: 'gloveda-revive', n: '04', name: 'Gloveda Revive', summary: 'Ayur-Medi cosmetic clinic website and admin panel', status: '[status]', logo: '/assets/logos/gloveda-revive.png' },
  { slug: 'neelagiri-heritage', n: '05', name: 'Neelagiri Heritage', summary: 'Hotel website and booking engine integration', status: '[status]', logo: '/assets/logos/neelagiri-heritage.png', crop: '0.12,0.11,0.75,0.5' },
];

export const workHref = (slug: string) => `/work/${slug}`;
