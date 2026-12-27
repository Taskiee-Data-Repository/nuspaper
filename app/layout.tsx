import type { Metadata, Viewport } from 'next';
import { Suspense, type ReactNode } from 'react';
import '@fontsource-variable/libre-franklin';
import '@fontsource-variable/source-serif-4';
import './globals.css';
import { Trail } from '@/components/back';
import { PlayerBar } from '@/components/listen';
import { EditionStep } from '@/components/edition';
import { Pad } from '@/components/pad';
import { Shell } from '@/components/shell';
import { Nav } from '@/components/client';

export const metadata: Metadata = { title: { default: 'Nuspaper', template: '%s | Nuspaper' }, description: 'A private newspaper: the publisher first, then what it means.', manifest: '/manifest.webmanifest', robots: { index: false, follow: false }, appleWebApp: { capable: true, title: 'Nuspaper' } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#0e1a1b' }] };

const EARLY = `addEventListener('popstate',function(){window.__wentBack=true},true);try{var t=localStorage.getItem('newsly-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t;var s=localStorage.getItem('newsly-size');if(s)document.documentElement.style.setProperty('--size',s)}catch(e){}`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: EARLY }} /></head>
      <body><div className="shell"><Suspense fallback={null}><Trail /><Nav /></Suspense>{children}<PlayerBar /><Shell /><Pad /><EditionStep /></div></body>
    </html>
  );
}
