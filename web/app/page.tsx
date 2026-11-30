import type { Metadata } from 'next';
import { PinFade } from '@/components/motion/PinFade';
import { Reveals } from '@/components/motion/Reveals';
import { Approach } from '@/components/sections/Approach';
import { Capabilities } from '@/components/sections/Capabilities';
import { Contact } from '@/components/sections/Contact';
import { Expertise } from '@/components/sections/Expertise';
import { Hero } from '@/components/sections/Hero';
import { Process } from '@/components/sections/Process';
import { SelectedWork } from '@/components/sections/SelectedWork';
import { SceneLoader } from '@/components/three/SceneLoader';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

export default function Home() {
  return (
    <>
      {/* the room (light), the real-time scene, and a vignette: all fixed behind the page */}
      <div className="room" aria-hidden="true" />
      <SceneLoader />
      <div className="vignette" aria-hidden="true" />
      <p className="fail" id="fail" role="status" />

      <main id="main" tabIndex={-1}>
        <Hero />
        <Approach />
        <Capabilities />
        <Process />
        <Expertise />
        <SelectedWork />
        <Contact />
      </main>

      <Reveals />
      <PinFade />
    </>
  );
}
