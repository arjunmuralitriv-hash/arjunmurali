'use client';

/**
 * The project enquiry form. A prototype: it checks the required fields in the browser and sends nothing, and says so.
 * There is deliberately no API route behind it yet.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { enhanceSelect } from '@/lib/ui/select';
import { enquiryForm as copy } from '@/content/home';
import { Button } from '@/components/ui';

function Field({ id, label, optional, full, children }: { id: string; label: string; optional?: boolean; full?: boolean; children: ReactNode }) {
  return (
    <div className={'field' + (full ? ' field--full' : '')}>
      <label htmlFor={id}>{label}{optional && <>{' '}<small>{copy.optional}</small></>}</label>
      {children}
    </div>
  );
}

export function EnquiryForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [status, setStatus] = useState('');

  // the two selects get the interface's own dropdown; the native controls stay underneath as the form's values
  useEffect(() => {
    const undo = [...(formRef.current?.querySelectorAll<HTMLSelectElement>('select.select') ?? [])].map(enhanceSelect);
    return () => undo.forEach((u) => u());
  }, []);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = formRef.current;
    if (!form) return;
    let firstBad: HTMLElement | null = null;
    for (const f of form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[required]')) {
      const bad = !f.value.trim() || (f.type === 'email' && !f.checkValidity());
      f.setAttribute('aria-invalid', bad ? 'true' : 'false');
      if (bad && !firstBad) firstBad = f;
    }
    if (firstBad) { setStatus(copy.messages.invalid); firstBad.focus(); }
    else setStatus(copy.messages.prototype);
  };

  return (
    <form ref={formRef} className="form contact__form" id="enquiry-form" noValidate aria-label={copy.ariaLabel} onSubmit={onSubmit}>
      <Field id="f-name" label={copy.fields.name}>
        <input className="input" id="f-name" name="name" type="text" autoComplete="name" required />
      </Field>
      <Field id="f-email" label={copy.fields.email}>
        <input className="input" id="f-email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field id="f-company" label={copy.fields.company} optional full>
        <input className="input" id="f-company" name="company" type="text" autoComplete="organization" />
      </Field>
      <Field id="f-type" label={copy.fields.type}>
        <select className="select" id="f-type" name="type" required defaultValue="">
          <option value="" disabled>{copy.typePrompt}</option>
          {copy.types.map((t) => <option key={t}>{t}</option>)}
        </select>
      </Field>
      <Field id="f-budget" label={copy.fields.budget} optional>
        <select className="select" id="f-budget" name="budget" defaultValue="">
          <option value="">{copy.budgetPlaceholder}</option>
        </select>
      </Field>
      <Field id="f-desc" label={copy.fields.description} full>
        <textarea className="textarea" id="f-desc" name="description" rows={5} required aria-describedby="f-desc-hint" />
        <p className="field__hint" id="f-desc-hint">{copy.descriptionHint}</p>
      </Field>
      <div className="form__foot">
        <p className="form__status" id="form-status" role="status" aria-live="polite">{status}</p>
        <Button type="submit" mark>{copy.submit}</Button>
      </div>
    </form>
  );
}
