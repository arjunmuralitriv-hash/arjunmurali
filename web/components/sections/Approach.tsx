/** 1 · Approach: the figure on the right, the copy on the left. */
import { Chapter, RichText } from '@/components/ui';
import { approach } from '@/content/home';

export function Approach() {
  return (
    <section className="section section--pin approach" id="approach" data-scene="1" aria-labelledby="approach-title">
      <div className="pin">
        <div className="wrap grid12">
          <Chapter value={approach.chapter} />
          <div className="col--left">
            <h2 className="display approach__title" id="approach-title"><RichText value={approach.title} /></h2>
            <p className="body approach__body">{approach.body}</p>
            <ol className="argument" aria-label={approach.argumentLabel}>
              {approach.argument.map((a) => (
                <li key={a.n}>
                  <span className="label label--accent">{a.n}</span>
                  <p className="argument__t">{a.term}</p>
                  <p className="argument__d">{a.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
