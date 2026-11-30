import type { Project } from './types';
import { avvvs } from './avvvs';
import { glovedaHerbals } from './gloveda-herbals';
import { latestPrintingErp } from './latest-printing-erp';
import { glovedaRevive } from './gloveda-revive';
import { neelagiriHeritage } from './neelagiri-heritage';

/** The case studies, in the order of the Selected Work list. */
export const projects: readonly Project[] = [avvvs, glovedaHerbals, latestPrintingErp, glovedaRevive, neelagiriHeritage];

export const getProject = (slug: string): Project | undefined => projects.find((p) => p.slug === slug);

export { projectListings, workHref, type ProjectListing } from './listings';
export { isPlaceholder, type Project } from './types';
