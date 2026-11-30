'use client';

/** Loads the scene on the client only, after the page itself is readable. */
import dynamic from 'next/dynamic';

const Scene = dynamic(() => import('./Scene'), { ssr: false, loading: () => null });

export function SceneLoader() {
  return <Scene />;
}
