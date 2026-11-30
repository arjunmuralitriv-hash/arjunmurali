/** 2 · Capabilities: the figure on the left, a ruled index on the right. data-hold: the measure stays while the rows scroll. */
import { Chapter } from '@/components/ui';
import { capabilities } from '@/content/home';

export function Capabilities() {
  return (
    <section className="section section--flow section--right capabilities" id="capabilities" data-scene="2" data-hold="" aria-labelledby="cap-title">
      <div className="wrap grid12">
        <Chapter value={capabilities.chapter} />
        <div className="col--right">
          <div className="section__head">
            <h2 className="display section__title" id="cap-title">{capabilities.title}</h2>
            <p className="label">{capabilities.note[0]}<br />{capabilities.note[1]}</p>
          </div>
          <ol className="capabilities__list">
            {capabilities.items.map((c) => (
              <li key={c.n} className="capability" data-reveal>
                <span className="label capability__n">{c.n}</span>
                <h3 className="capability__name">{c.name}</h3>
                <p className="capability__desc">{c.problem}<em>{c.delivers}</em></p>
                <ul className="capability__list">{c.items.map((i) => <li key={i}>{i}</li>)}</ul>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
