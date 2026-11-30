/** 0 · Hero: full screen, the headline runs across the scene. */
import { ButtonLink, Chapter, GridRules, delay } from '@/components/ui';
import { hero } from '@/content/home';
import { cta } from '@/content/site';

export function Hero() {
  return (
    <section className="hero" data-scene="0" aria-labelledby="hero-title">
      <GridRules />
      <div className="hero__main">
        <div className="wrap grid12">
          <h1 className="display hero__title" id="hero-title" data-reveal>
            {hero.lines.map((l) => <span key={l.text} className={l.soft ? 'soft' : undefined}>{l.text}</span>)}
          </h1>
          <div className="hero__row">
            <Chapter value={hero.chapter} reveal style={delay('.1s')} />
            <div className="hero__copy" data-reveal style={delay('.16s')}>
              <p className="label hero__position">{hero.position}</p>
              <p className="lede hero__lede">{hero.lede}</p>
            </div>
            <div className="hero__actions" data-reveal style={delay('.24s')}>
              <ButtonLink href="#enquiry" mark>{cta.primary}</ButtonLink>
              <ButtonLink href="#work" variant="outline">{cta.secondary}</ButtonLink>
            </div>
          </div>
        </div>
      </div>
      <div className="hero__foot">
        <div className="wrap hero__foot-in">
          <a className="label hero__scroll" href="#approach"><i aria-hidden="true" />{hero.scroll}</a>
          <ul className="hero__disciplines" aria-label="Disciplines">
            {hero.disciplines.map((d) => <li key={d} className="label">{d}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}
