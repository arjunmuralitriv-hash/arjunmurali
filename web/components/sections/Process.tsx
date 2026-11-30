/** 3 · How I work: the figure on the right. The anchor sits early so all six steps light while the list is pinned; the scene adds .on to each step as the carving passes it. */
import { Chapter, RichText } from '@/components/ui';
import { process } from '@/content/home';

export function Process() {
  return (
    <section className="section section--pin process" id="process" data-scene="3" style={{ minHeight: '220vh' }} aria-labelledby="process-title">
      <i className="anchor" data-anchor="" style={{ top: '36%' }} aria-hidden="true" />
      <div className="pin">
        <div className="wrap grid12">
          <Chapter value={process.chapter} />
          <div className="col--left-narrow">
            <h2 className="display section__title" id="process-title"><RichText value={process.title} /></h2>
            <ul className="steps">
              {process.steps.map((s) => <li key={s.n}><b>{s.n}</b><span>{s.name}</span><em>{s.detail}</em></li>)}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
