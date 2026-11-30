/** 4 · Technical expertise: close on the finished figure, right. */
import { Chapter, RichText } from '@/components/ui';
import { expertise } from '@/content/home';

export function Expertise() {
  return (
    <section className="section section--pin expertise" id="expertise" data-scene="4" aria-labelledby="expertise-title">
      <div className="pin">
        <div className="wrap grid12">
          <Chapter value={expertise.chapter} />
          <div className="col--left-narrow">
            <h2 className="display section__title" id="expertise-title"><RichText value={expertise.title} /></h2>
            <ul className="stack">
              {expertise.stack.map((s) => <li key={s.area}><b>{s.area}</b><span>{s.tools}</span></li>)}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
