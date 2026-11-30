// select.js: generated from web/lib/ui/select.ts (types removed). Edit that file, not this one.
(function () {
/**
 * A dropdown that matches the interface, laid over a native <select>.
 * The <select> stays in the form (it still holds the name, the value and `required`); it is only hidden from sight.
 * What the visitor uses is a button and a list with the listbox keyboard pattern: arrows, Home, End, Enter, Escape, type to find.
 * Without JavaScript the native control is used as it is. Returns a function that undoes everything.
 */
let serial = 0;
function enhanceSelect(select) {
    const field = select.parentElement;
    if (!field || select.dataset.enhanced)
        return () => { };
    select.dataset.enhanced = '1';
    const uid = `dd-${++serial}`;
    const label = select.id ? document.querySelector(`label[for="${select.id}"]`) : null;
    if (label && !label.id)
        label.id = `${uid}-label`;
    const wrap = document.createElement('div');
    wrap.className = 'dd';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'select dd__btn';
    btn.id = `${uid}-btn`;
    btn.setAttribute('role', 'combobox');
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', `${uid}-list`);
    if (label)
        btn.setAttribute('aria-labelledby', `${label.id} ${btn.id}`);
    if (select.required)
        btn.setAttribute('aria-required', 'true');
    const list = document.createElement('ul');
    list.className = 'dd__list';
    list.id = `${uid}-list`;
    list.setAttribute('role', 'listbox');
    list.tabIndex = -1;
    list.hidden = true;
    list.setAttribute('data-lenis-prevent', '');
    if (label)
        list.setAttribute('aria-labelledby', label.id);
    wrap.append(btn, list);
    field.insertBefore(wrap, select.nextSibling);
    select.classList.add('select--native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    const choices = [...select.options].filter((o) => !o.disabled);
    const items = choices.map((o, i) => {
        const li = document.createElement('li');
        li.className = 'dd__opt';
        li.id = `${uid}-opt-${i}`;
        li.setAttribute('role', 'option');
        li.textContent = o.textContent;
        list.append(li);
        return li;
    });
    let active = -1, open = false, typed = '', typedAt = 0;
    const sync = () => {
        const cur = select.selectedOptions[0];
        btn.textContent = cur ? cur.textContent : '';
        btn.classList.toggle('is-empty', !cur || !cur.value);
        items.forEach((li, i) => li.setAttribute('aria-selected', String(choices[i] === cur)));
        const bad = select.getAttribute('aria-invalid');
        if (bad)
            btn.setAttribute('aria-invalid', bad);
        else
            btn.removeAttribute('aria-invalid');
    };
    const setActive = (i) => {
        active = Math.max(0, Math.min(items.length - 1, i));
        items.forEach((li, k) => li.classList.toggle('is-active', k === active));
        btn.setAttribute('aria-activedescendant', items[active].id);
        items[active].scrollIntoView({ block: 'nearest' });
    };
    const show = () => {
        if (open || !items.length)
            return;
        open = true;
        list.hidden = false;
        wrap.classList.add('is-open');
        field.classList.add('has-open');
        btn.setAttribute('aria-expanded', 'true');
        // open upward when there is no room below
        const r = btn.getBoundingClientRect();
        wrap.classList.toggle('is-up', innerHeight - r.bottom < list.offsetHeight + 16 && r.top > list.offsetHeight + 16);
        setActive(Math.max(0, choices.indexOf(select.selectedOptions[0])));
    };
    const hide = () => {
        if (!open)
            return;
        open = false;
        list.hidden = true;
        wrap.classList.remove('is-open', 'is-up');
        field.classList.remove('has-open');
        btn.setAttribute('aria-expanded', 'false');
        btn.removeAttribute('aria-activedescendant');
    };
    const choose = (i) => {
        const o = choices[i];
        if (!o)
            return;
        select.value = o.value;
        o.selected = true;
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
        if (select.getAttribute('aria-invalid') === 'true')
            select.setAttribute('aria-invalid', 'false');
        sync();
        hide();
    };
    const onKey = (e) => {
        const k = e.key;
        if (!open) {
            if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') {
                e.preventDefault();
                show();
            }
            return;
        }
        if (k === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            hide();
        }
        else if (k === 'ArrowDown') {
            e.preventDefault();
            setActive(active + 1);
        }
        else if (k === 'ArrowUp') {
            e.preventDefault();
            setActive(active - 1);
        }
        else if (k === 'Home') {
            e.preventDefault();
            setActive(0);
        }
        else if (k === 'End') {
            e.preventDefault();
            setActive(items.length - 1);
        }
        else if (k === 'Enter' || k === ' ') {
            e.preventDefault();
            choose(active);
        }
        else if (k === 'Tab')
            hide();
        else if (k.length === 1) {
            const now = Date.now();
            typed = now - typedAt > 700 ? k : typed + k;
            typedAt = now;
            const hit = choices.findIndex((o) => (o.textContent || '').toLowerCase().startsWith(typed.toLowerCase()));
            if (hit > -1)
                setActive(hit);
        }
    };
    const onBtn = () => (open ? hide() : show());
    const onList = (e) => { const li = e.target.closest('.dd__opt'); if (li) {
        choose(items.indexOf(li));
        btn.focus();
    } };
    const onMove = (e) => { const li = e.target.closest('.dd__opt'); if (li) {
        const i = items.indexOf(li);
        if (i !== active) {
            active = i;
            items.forEach((n, k) => n.classList.toggle('is-active', k === i));
            btn.setAttribute('aria-activedescendant', li.id);
        }
    } };
    const onAway = (e) => { if (open && !wrap.contains(e.target))
        hide(); };
    const onNativeFocus = () => btn.focus(); // a click on the label, or validation, lands on the hidden control: pass it on
    const watch = new MutationObserver(sync);
    btn.addEventListener('click', onBtn);
    btn.addEventListener('keydown', onKey);
    list.addEventListener('click', onList);
    list.addEventListener('mousemove', onMove);
    list.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus on the button
    document.addEventListener('pointerdown', onAway);
    select.addEventListener('focus', onNativeFocus);
    select.addEventListener('change', sync);
    watch.observe(select, { attributes: true, attributeFilter: ['aria-invalid'] });
    select.form?.addEventListener('reset', () => setTimeout(sync));
    sync();
    return () => {
        watch.disconnect();
        document.removeEventListener('pointerdown', onAway);
        select.removeEventListener('focus', onNativeFocus);
        select.removeEventListener('change', sync);
        wrap.remove();
        field.classList.remove('has-open');
        select.classList.remove('select--native');
        select.removeAttribute('tabindex');
        select.removeAttribute('aria-hidden');
        delete select.dataset.enhanced;
    };
}

document.querySelectorAll("select.select").forEach(enhanceSelect);
})();
