'use client';

/**
 * The real-time story film behind the home page. Client only (loaded with next/dynamic, ssr: false).
 * The canvas is created per mount and removed on unmount, so a remount (React strict mode, or navigating back to the
 * home page) always starts from a fresh WebGL context and the old one is released.
 */
import { useEffect, useRef } from 'react';
import { startStory } from '@/lib/story/story';

export default function Scene() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const cv = document.createElement('canvas');
    cv.className = 'scene';
    cv.setAttribute('aria-hidden', 'true');
    el.prepend(cv);

    const q = new URLSearchParams(location.search);
    const ctl = new AbortController();
    let dispose = () => {};
    const display = getComputedStyle(document.documentElement).getPropertyValue('--display').trim();
    startStory(cv, {
      root: document.getElementById('main') ?? document,
      fail: document.getElementById('fail'),
      model: q.get('model') || undefined,
      maps: q.get('maps') !== '0',
      displayFamily: display || undefined,
      // test helpers (go, jump, look, __cam): always in development, and in a production build only with ?debug=story
      debug: process.env.NODE_ENV === 'development' || q.get('debug') === 'story',
      signal: ctl.signal,
    }).then((h) => {
      if (ctl.signal.aborted) h.dispose(); else dispose = () => h.dispose();
    }, (e: unknown) => console.warn('The story scene stopped:', e));

    return () => {
      ctl.abort();
      dispose();
      cv.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
      cv.remove();
    };
  }, []);

  return <div ref={host} className="scene-host" aria-hidden="true" />;
}
