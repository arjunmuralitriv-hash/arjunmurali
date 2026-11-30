/** A run of inline text: plain, or a fragment set in the softer tone (the site's only form of emphasis). */
export type Inline = string | { readonly soft: string };

/** Inline rich text: a sequence of runs. */
export type Rich = readonly Inline[];

export interface Chapter {
  readonly n: string;
  readonly label: string;
}
