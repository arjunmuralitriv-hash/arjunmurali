/**
 * A short case study: the selling version of a project. Rendered by app/work/[slug]/page.tsx.
 * `sources` and `open` are working notes for the owner (evidence ids and unanswered questions): kept with the data, never rendered.
 */
export interface Project {
  readonly slug: string;
  readonly name: string;
  readonly descriptor: string;
  readonly industry: string;
  readonly type: string;
  /** Publication status. The literal "[status]" means unconfirmed: the status fact is then left out of the page. */
  readonly status: string;
  /** One sentence, set large as the page's lede. */
  readonly summary: string;
  /** The problem as the client stated it; null until there is evidence for it (then nothing is shown). */
  readonly challenge: string | null;
  /** What was built: three or four indexed rows. */
  readonly built: readonly { readonly title: string; readonly text: string }[];
  /** One verified figure, set very large; null when none is strong enough. */
  readonly standout: { readonly figure: string; readonly label: string } | null;
  readonly stack: readonly string[];
  /** One sentence on how the work was done. */
  readonly method: string;
  /** Images wanted for the gallery (label, aspect ratio such as "16:10"). Not rendered until real files exist. */
  readonly images: readonly { readonly label: string; readonly ratio: string; readonly src?: string }[];
  /** Evidence ids per field. Never rendered. */
  readonly sources: Readonly<Record<string, readonly string[] | readonly (readonly string[])[]>>;
  /** Open questions for the owner. Never rendered. */
  readonly open: readonly string[];
}

/** True when a status value is still a placeholder. */
export const isPlaceholder = (v: string): boolean => /^\[.*\]$/.test(v.trim());
