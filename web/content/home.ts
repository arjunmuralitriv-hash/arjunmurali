/** Copy for the home page, section by section. Rendered by components/sections. */
import type { Chapter, Rich } from './types';

export const hero = {
  lines: [
    { text: 'Made to measure.', soft: false },
    { text: 'Built to last.', soft: true },
  ],
  chapter: { n: 'I.', label: 'The idea' } satisfies Chapter,
  position: 'Independent digital strategist & full-stack solutions architect',
  lede: 'I work across strategy, engineering and creative technology to build digital products, intelligent systems and experiences that move businesses forward.',
  scroll: 'Scroll',
  disciplines: ['Strategy', 'Engineering', 'Creative technology'],
} as const;

export const approach = {
  chapter: { n: 'II.', label: 'The figure inside' } satisfies Chapter,
  title: ['Good technology begins ', { soft: 'with understanding' }, ' the problem.'] satisfies Rich,
  body: 'Before anything is built, I want to know what the business is trying to achieve, who will use the thing, what it has to connect to, who will run it on an ordinary Tuesday, and how it earns its cost back. They are one argument, and the build is only as sound as its weakest line.',
  argumentLabel: 'Five parts of one argument',
  argument: [
    { n: '01', term: 'Objective', detail: 'What the business needs to be true afterwards.' },
    { n: '02', term: 'User', detail: 'Who touches it, and what they came to do.' },
    { n: '03', term: 'Architecture', detail: 'What it is made of and what it joins to.' },
    { n: '04', term: 'Operations', detail: 'Who keeps it running once I have left.' },
    { n: '05', term: 'Outcome', detail: 'How the work pays for itself.' },
  ],
} as const;

export interface Capability {
  readonly n: string;
  readonly name: string;
  /** The problem it addresses. */
  readonly problem: string;
  /** What is delivered, and why it matters. */
  readonly delivers: string;
  readonly items: readonly string[];
}

export const capabilities = {
  chapter: { n: 'III.', label: 'The measure' } satisfies Chapter,
  title: 'Capabilities.',
  note: ['Six disciplines,', 'one pair of hands'],
  items: [
    { n: '01', name: 'Digital strategy', problem: 'For a business that knows it has to change but not in what order.', delivers: 'You get a plan that ranks what to build, what to buy and what to leave alone.', items: ['Digital transformation', 'Technology consulting', 'Product planning', 'Process analysis', 'Growth strategy'] },
    { n: '02', name: 'Full-stack engineering', problem: 'For products that must work on the first day and still be maintainable years in.', delivers: 'Applications built end to end, from the data model to the deployment.', items: ['Web applications', 'Backend architecture', 'API development', 'Database architecture', 'SaaS development', 'Deployment & infrastructure'] },
    { n: '03', name: 'Immersive digital experiences', problem: 'For a product that is hard to feel through a flat page.', delivers: 'Interactive 3D and motion that let a visitor understand it by handling it.', items: ['3D websites', 'WebGL experiences', 'Interactive storytelling', 'Motion-driven interfaces', 'Product visualisation'] },
    { n: '04', name: 'Enterprise systems', problem: 'For operations that run on spreadsheets, phone calls and memory.', delivers: 'Systems that keep orders, accounts and stock in one place that everyone trusts.', items: ['ERP architecture', 'Workflow automation', 'Accounting integrations', 'Data management', 'Process digitisation'] },
    { n: '05', name: 'Digital growth', problem: 'For marketing spend that cannot be traced to a sale.', delivers: 'Campaigns planned and measured so each decision has a number behind it.', items: ['Performance marketing', 'Campaign strategy', 'Marketing analytics', 'Conversion optimisation', 'Brand positioning'] },
    { n: '06', name: 'Creative technology', problem: 'For ideas that fall between a design studio and a development team.', delivers: 'Art direction and code handled together, so nothing is lost in the handover.', items: ['Digital art direction', 'Brand experiences', 'Creative development', 'Cinematic storytelling', 'Interactive product experiences'] },
  ] satisfies readonly Capability[],
} as const;

export const process = {
  chapter: { n: 'IV.', label: 'The carving' } satisfies Chapter,
  title: ['How ', { soft: 'I work.' }] satisfies Rich,
  steps: [
    { n: '01', name: 'Discover', detail: 'The business, users, objectives and constraints.' },
    { n: '02', name: 'Strategise', detail: 'The solution, priorities, architecture and scope.' },
    { n: '03', name: 'Design', detail: 'The experience, interface and technical blueprint.' },
    { n: '04', name: 'Engineer', detail: 'The application, integrations and infrastructure.' },
    { n: '05', name: 'Validate', detail: 'Functionality, performance, accessibility and reliability.' },
    { n: '06', name: 'Deploy', detail: 'Release and operational handover.' },
  ],
} as const;

export const expertise = {
  chapter: { n: 'V.', label: 'The finish' } satisfies Chapter,
  title: ['Technical ', { soft: 'expertise.' }] satisfies Rich,
  stack: [
    { area: 'Frontend', tools: 'Next.js, React, TypeScript, Tailwind CSS, React Three Fiber, Three.js' },
    { area: 'Motion and 3D', tools: 'GSAP, ScrollTrigger, Blender, GLTF, WebGL' },
    { area: 'Backend and data', tools: 'Laravel, Node.js, Prisma, Supabase, SQL Server, REST APIs, Shopify Storefront API' },
    { area: 'Infrastructure', tools: 'GitHub, Vercel, Linux, Hostinger, deployment and CI workflows' },
  ],
} as const;

export const work = {
  chapter: { n: 'VI.', label: 'The gallery' } satisfies Chapter,
  title: ['Selected ', { soft: 'work.' }] satisfies Rich,
  note: 'Five projects',
} as const;

export const contactSection = {
  chapter: { n: 'VII.', label: 'The building' } satisfies Chapter,
  title: ['Have something ', { soft: 'worth building?' }] satisfies Rich,
  body: "Whether you are developing a digital product, transforming an existing operation, or exploring a new digital experience, let's discuss what can be built.",
  aside: {
    label: 'Project enquiry',
    title: 'Tell me what needs to be built.',
    note: 'Six fields. Company and budget are optional.',
  },
} as const;

/** The enquiry form. A prototype: it checks the required fields and sends nothing. */
export const enquiryForm = {
  ariaLabel: 'Project enquiry',
  optional: 'Optional',
  fields: {
    name: 'Name',
    email: 'Email',
    company: 'Company',
    type: 'Project type',
    budget: 'Estimated budget',
    description: 'Project description',
  },
  typePrompt: 'Select one',
  types: ['Digital strategy', 'Full-stack engineering', 'Immersive digital experience', 'Enterprise system', 'Digital growth', 'Creative technology', 'Not sure yet'],
  /** Budget ranges are still to be supplied. */
  budgetPlaceholder: '[ranges to be supplied]',
  descriptionHint: 'What it is, who it is for, and what has to be true when it is finished.',
  submit: 'Send enquiry',
  messages: {
    invalid: 'Please complete the marked fields.',
    prototype: 'Prototype only. Nothing has been sent.',
  },
} as const;
