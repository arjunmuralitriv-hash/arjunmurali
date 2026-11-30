/** 6 · Contact: the building is seen first; the enquiry form follows on a solid surface. */
import { EnquiryForm } from '@/components/contact/EnquiryForm';
import { ButtonLink, Chapter, RichText } from '@/components/ui';
import { contactSection } from '@/content/home';
import { cta } from '@/content/site';

export function Contact() {
  return (
    <section className="section contact" id="contact" data-scene="6" aria-labelledby="contact-title">
      <div className="contact__view" data-anchor="">
        <div className="pin">
          <div className="wrap grid12">
            <Chapter value={contactSection.chapter} />
            <div className="contact__intro">
              <h2 className="display contact__title" id="contact-title"><RichText value={contactSection.title} /></h2>
              <p className="body">{contactSection.body}</p>
              <ButtonLink href="#enquiry" mark>{cta.primary}</ButtonLink>
            </div>
          </div>
        </div>
      </div>

      <div className="wrap">
        <div className="panel contact__panel grid12" id="enquiry">
          <div className="contact__aside">
            <p className="label label--accent">{contactSection.aside.label}</p>
            <h3>{contactSection.aside.title}</h3>
            <p>{contactSection.aside.note}</p>
          </div>
          <EnquiryForm />
        </div>
      </div>
    </section>
  );
}
