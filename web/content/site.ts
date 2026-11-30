/** Identity, navigation and footer copy shared by every page. */

export const identity = {
  name: 'Arjun Murali',
  position: 'Independent digital strategist & full-stack solutions architect',
  motto: 'Made to measure. Built to last.',
  copyright: '© 2026 Arjun Murali',
} as const;

/** Home-page sections, in order. `id` is the fragment on the home page. */
export const sectionNav = [
  { id: 'approach', label: 'Approach', index: 'Approach' },
  { id: 'capabilities', label: 'Capabilities', index: 'Capabilities' },
  { id: 'process', label: 'Process', index: 'Process' },
  { id: 'expertise', label: 'Expertise', index: 'Expertise' },
  { id: 'work', label: 'Work', index: 'Selected work' },
  { id: 'contact', label: 'Contact', index: 'Contact' },
] as const;

export const cta = {
  primary: 'Discuss a Project',
  secondary: 'Explore Selected Work',
} as const;

/**
 * Contact details. These are placeholders until real details are supplied:
 * a value in square brackets is rendered as a visible placeholder, never as a link.
 */
export const contact = {
  email: '[email]',
  linkedIn: '[LinkedIn]',
  enquiryLabel: 'Project enquiry form',
} as const;

export const footer = {
  chapter: { n: 'Fin.', label: 'The next piece' },
  call: ['Start with ', { soft: 'the problem.' }] as const,
  note: 'Tell me what the business needs to be true when the work is finished. The rest follows from that.',
  backToTop: 'Back to top',
  columns: { index: 'Index', work: 'Selected work', contact: 'Contact', colophon: 'Colophon' },
  colophon: [
    { term: 'Type', detail: 'Shippori Mincho, Hanken Grotesk, Geist Mono' },
    { term: 'Scene', detail: 'Drawn live in the browser. Nothing on this page is a video.' },
    { term: 'Figure', detail: "Terpsichore Lyran, from the Cleveland Museum of Art's open-access scan, 1968.212" },
    { term: 'In dust', detail: "Giuliano de' Medici, after Michelangelo, from a cast scanned by SMK, the National Gallery of Denmark" },
  ],
  mark: ['Arjun', 'Murali'],
} as const;
