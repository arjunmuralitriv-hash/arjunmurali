'use client';

/** Skip to the main landmark. Smooth scrolling takes over the jump, so focus is moved to <main> here as well. */
export function SkipLink() {
  return (
    <a className="skip" href="#main" onClick={() => document.getElementById('main')?.focus({ preventScroll: true })}>
      Skip to content
    </a>
  );
}
