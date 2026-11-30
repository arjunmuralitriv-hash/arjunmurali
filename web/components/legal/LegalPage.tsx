/** A plain reading page for a legal document: title, version line, numbered sections. Values still to be supplied are marked, not hidden. */
import type { ReactNode } from 'react';
import { GridRules } from '@/components/ui';
import type { LegalDoc } from '@/content/legal';

/** `[[PLACEHOLDER: …]]` becomes a marked span, so nobody mistakes a draft value for a real one. */
function withPlaceholders(text: string): ReactNode[] {
  return text.split(/(\[\[PLACEHOLDER: [^\]]+\]\])/g).map((part, i) => {
    const m = /^\[\[PLACEHOLDER: ([^\]]+)\]\]$/.exec(part);
    return m ? <mark className="legal__ph" key={i}>[{m[1]}]</mark> : part;
  });
}

export function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <main id="main" className="legal" tabIndex={-1}>
      <GridRules />
      <div className="wrap legal__in">
        <header className="legal__head">
          <p className="label label--accent">Legal</p>
          <h1 className="display legal__title">{doc.title}</h1>
          <p className="label legal__meta">Version {doc.version} · Effective {withPlaceholders(doc.effective)}</p>
          {doc.draft && <p className="legal__draft">Draft. This text has not yet been reviewed by a lawyer and is not in force.</p>}
          <p className="body legal__intro">{doc.intro}</p>
        </header>
        <ol className="legal__sections">
          {doc.sections.map((s, i) => (
            <li className="legal__section" key={s.h}>
              <h2 className="legal__h"><span className="label">{String(i + 1).padStart(2, '0')}</span>{s.h}</h2>
              <div className="legal__body">
                {s.p?.map((t) => <p key={t}>{withPlaceholders(t)}</p>)}
                {s.list && <ul>{s.list.map((t) => <li key={t}>{withPlaceholders(t)}</li>)}</ul>}
                {s.after?.map((t) => <p key={t}>{withPlaceholders(t)}</p>)}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
