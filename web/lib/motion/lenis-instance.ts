import type Lenis from 'lenis';

/** The page's single Lenis instance, shared by the motion layer and the story scene's test helpers. Null when smooth scrolling is off. */
let instance: Lenis | null = null;

export const getLenis = (): Lenis | null => instance;
export const setLenis = (l: Lenis | null): void => {
  instance = l;
};
