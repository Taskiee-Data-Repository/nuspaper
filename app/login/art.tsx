// The product in one picture: a story lifted out of a stack of printed papers, ready to read.
const W = [100, 94, 98, 91, 100, 96, 88, 99, 93, 97, 100, 90, 95, 99, 92, 98];
const Lines = ({ x, y, w, n, gap = 9, h = 3.4, last = 58, c = 'ln' }: { x: number; y: number; w: number; n: number; gap?: number; h?: number; last?: number; c?: string }) => <>{Array.from({ length: n }, (_, i) => <rect key={i} className={c} x={x} y={y + i * gap} width={(w * (i === n - 1 ? last : W[(i + n) % W.length])) / 100} height={h} rx="1" />)}</>;
const LEAVES: [number, number, number][] = [[-62, 92, 0], [-40, 118, 1], [-20, 132, 0], [2, 138, 1], [22, 126, 0], [44, 108, 1], [66, 84, 0]];
export function PageArt() {
  return (
    <svg className="art" viewBox="0 0 800 560" aria-hidden="true">
      <defs>
        <linearGradient id="pp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#e9eeee" /></linearGradient>
        <linearGradient id="back" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#b9c8c8" /><stop offset="1" stopColor="#dfe8e7" /></linearGradient>
        <linearGradient id="mug" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#f5f8f8" /><stop offset="0.6" stopColor="#dbe4e4" /><stop offset="1" stopColor="#a9bcbc" /></linearGradient>
        <linearGradient id="pot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8fb0af" /><stop offset="1" stopColor="#4b7776" /></linearGradient>
        <linearGradient id="leafa" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#0d6a55" /><stop offset="1" stopColor="#57b98a" /></linearGradient>
        <linearGradient id="leafb" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#0a5246" /><stop offset="1" stopColor="#2f9271" /></linearGradient>
        <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="13" /></filter>
        <filter id="wide" x="-30%" y="-90%" width="160%" height="280%"><feGaussianBlur stdDeviation="26" /></filter>
        <filter id="far" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.2" /></filter>
      </defs>
      <g className="far" filter="url(#far)"><g transform="rotate(-5 690 250)"><rect x="560" y="120" width="250" height="330" rx="4" fill="#2b7674" /><rect x="580" y="146" width="150" height="16" fill="#0c4a4b" /><Lines x={580} y={182} w={96} n={14} gap={11} h={4} c="dim" /><rect x="692" y="180" width="104" height="72" fill="#12595a" /><Lines x={692} y={266} w={100} n={9} gap={11} h={4} c="dim" /></g></g>
      <ellipse cx="370" cy="500" rx="430" ry="46" fill="#011a1c" opacity="0.5" filter="url(#wide)" />
      <g><g transform="translate(74 400)">{LEAVES.map(([a, l, c], i) => <path key={i} d={`M0 0 C ${-l * 0.2} ${-l * 0.42}, ${-l * 0.13} ${-l * 0.8}, 0 ${-l} C ${l * 0.13} ${-l * 0.8}, ${l * 0.2} ${-l * 0.42}, 0 0 Z`} transform={`rotate(${a})`} fill={c ? 'url(#leafb)' : 'url(#leafa)'} />)}</g><path d="M36 392 H112 L104 470 Q103 476 96 476 H52 Q45 476 44 470 Z" fill="url(#pot)" /></g>
      <ellipse cx="390" cy="506" rx="250" ry="17" fill="#011a1c" opacity="0.6" filter="url(#soft)" />
      {[-20, -15, -10, -5].map((r, i) => <g key={r} transform={`rotate(${r} 420 470)`}><rect x={222 + i * 5} y={70 + i * 2} width="280" height="396" rx="3" fill="url(#back)" stroke="#9db1b1" strokeWidth="0.8" /><Lines x={232 + i * 5} y={94} w={60} n={36} gap={10} /></g>)}
      <g transform="rotate(-6 390 300)">
        <rect x="246" y="62" width="284" height="430" rx="3" fill="#021f21" opacity="0.4" filter="url(#soft)" />
        <rect x="240" y="54" width="290" height="438" rx="3" fill="url(#pp)" />
        <text className="name" x="258" y="101">Nuspaper</text>
        <rect className="ink" x="258" y="114" width="254" height="3" /><Lines x={258} y={123} w={86} n={1} last={100} /><Lines x={452} y={123} w={60} n={1} last={100} />
        <rect className="ink" x="258" y="140" width="196" height="11" rx="1" /><rect className="ink" x="258" y="157" width="150" height="11" rx="1" />
        <rect x="258" y="180" width="196" height="124" fill="#cfe5e2" /><path d="M258 276 L286 258 L310 266 L338 232 L364 243 L392 212 L418 220 L454 190 V304 H258 Z" fill="#0b6c6b" opacity="0.4" /><path d="M258 276 L286 258 L310 266 L338 232 L364 243 L392 212 L418 220 L454 190" fill="none" stroke="#0b5d5e" strokeWidth="3.500" strokeLinejoin="round" />
        <Lines x={258} y={318} w={91} n={18} /><Lines x={363} y={318} w={91} n={18} last={80} />
        <Lines x={466} y={142} w={46} n={36} last={70} />
      </g>
      <g className="lift"><g transform="rotate(4 576 320)">
        <rect x="488" y="142" width="186" height="356" rx="12" fill="#011a1c" opacity="0.55" filter="url(#soft)" />
        <rect x="484" y="126" width="188" height="360" rx="12" fill="url(#pp)" />
        <rect x="502" y="146" width="40" height="7" rx="2" fill="#0b5d5e" />
        <rect className="ink" x="502" y="164" width="150" height="13" rx="2" /><rect className="ink" x="502" y="184" width="136" height="13" rx="2" /><rect className="ink" x="502" y="204" width="92" height="13" rx="2" />
        <Lines x={502} y={236} w={152} n={7} gap={12.5} h={4.6} last={64} />
        <rect x="497" y="329" width="160" height="42" rx="4" fill="#f7c65b" /><Lines x={502} y={335} w={150} n={3} gap={12.5} h={4.6} last={82} c="ln strong" />
        <Lines x={502} y={386} w={152} n={7} gap={12.5} h={4.6} last={46} />
      </g></g>
      <path d="M650 92 L664 62 M674 106 L704 86" stroke="#eafffb" strokeWidth="6" strokeLinecap="round" />
      <g><ellipse cx="196" cy="509" rx="66" ry="9" fill="#011a1c" opacity="0.7" filter="url(#soft)" /><path d="M150 432 C112 424, 106 486, 154 484" fill="none" stroke="#c9d5d5" strokeWidth="11" strokeLinecap="round" /><path d="M146 414 H240 V492 Q240 508 224 508 H162 Q146 508 146 492 Z" fill="url(#mug)" /><ellipse cx="193" cy="414" rx="47" ry="7.500" fill="#8fa5a5" /><ellipse cx="193" cy="415.500" rx="41" ry="5" fill="#3b2a20" /><text className="name" x="193" y="478" textAnchor="middle" style={{ fontSize: 40 }}>N</text></g>
    </svg>
  );
}
export const Wave = () => <svg className="wave" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 46 C 220 -10, 420 20, 660 66 S 1140 110, 1440 40 V120 H0 Z" /></svg>;
