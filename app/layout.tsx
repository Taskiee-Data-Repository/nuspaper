import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/libre-franklin';
import '@fontsource-variable/source-serif-4';
import './globals.css';
import { Nav } from '@/components/client';

export const metadata: Metadata = { title: { default: 'Nuspaper', template: '%s | Nuspaper' }, description: 'A private newspaper: the publisher first, then what it means.', manifest: '/manifest.webmanifest', robots: { index: false, follow: false }, appleWebApp: { capable: true, title: 'Nuspaper' } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#0e1a1b' }] };

const EARLY = `try{var t=localStorage.getItem('newsly-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t;var s=localStorage.getItem('newsly-size');if(s)document.documentElement.style.setProperty('--size',s)}catch(e){}`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: EARLY }} /></head>
      <body><div className="shell"><Nav />{children}</div></body>
    </html>
  );
}
