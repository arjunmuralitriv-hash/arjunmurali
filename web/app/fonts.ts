/** The three faces, self-hosted at build time by next/font and exposed as CSS variables read by app/styles/site.css. */
import { Geist_Mono, Hanken_Grotesk, Shippori_Mincho } from 'next/font/google';

export const display = Shippori_Mincho({ weight: ['400', '500'], subsets: ['latin'], display: 'swap', variable: '--font-display' });
export const body = Hanken_Grotesk({ weight: ['400', '500', '600'], subsets: ['latin'], display: 'swap', variable: '--font-body' });
export const mono = Geist_Mono({ weight: ['400', '500'], subsets: ['latin'], display: 'swap', variable: '--font-mono' });

export const fontVariables = [display.variable, body.variable, mono.variable].join(' ');
