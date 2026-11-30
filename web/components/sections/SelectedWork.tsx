/** 5 · Selected work: a pause in the story. The figure is a dim silhouette at the right while the dust forms each project's mark (data-logo, data-crop). */
import Link from 'next/link';
import { Badge, Chapter, RichText } from '@/components/ui';
import { work } from '@/content/home';
import { projectListings, workHref } from '@/content/projects/listings';

export function SelectedWork() {
  return (
    <section className="section section--pin work" id="work" data-scene="5" data-hold="" aria-labelledby="work-title">
      <div className="pin">
        <div className="wrap grid12">
          <Chapter value={work.chapter} />
          <div className="col--wide">
            <div className="section__body">
              <div className="section__head">
                <h2 className="display section__title" id="work-title"><RichText value={work.title} /></h2>
                <p className="label">{work.note}</p>
              </div>
              <ol>
                {projectListings.map((p) => (
                  <li key={p.slug} className="work__row" data-logo={p.logo} data-crop={p.crop}>
                    <span className="label work__n">{p.n}</span>
                    <h3 className="work__title"><Link href={workHref(p.slug)}>{p.name}</Link></h3>
                    <p className="work__desc">{p.summary}</p>
                    <Badge className="work__status">{p.status}</Badge>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
