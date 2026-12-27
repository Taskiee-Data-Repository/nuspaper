'use client';

import { useEffect, useRef, useState } from 'react';

/** The publisher's own photo, loaded from the publisher. It disappears cleanly if it cannot be loaded. */
export function Photo({ src, alt = '', credit, className = '', eager }: { src: string; alt?: string; credit?: string; className?: string; eager?: boolean }) {
  const [gone, setGone] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => { const i = ref.current; if (i?.complete && i.naturalWidth === 0) setGone(true); }, []);
  if (gone) return null;
  return (
    <figure className={`photo ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={ref} src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} decoding="async" referrerPolicy="no-referrer" onError={() => setGone(true)} onLoad={(e) => { if (e.currentTarget.naturalWidth < 60) setGone(true); }} />
      {credit && <figcaption>{credit}</figcaption>}
    </figure>
  );
}
