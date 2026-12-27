// The product in one picture: a story lifted out of a crowded printed page, ready to read.
const W = [100, 94, 98, 91, 100, 96, 88, 99, 93, 97, 100, 90, 95, 99, 92, 98];
const Lines = ({ x, y, w, n, gap = 9, h = 3.6, last = 58, c = 'ln' }: { x: number; y: number; w: number; n: number; gap?: number; h?: number; last?: number; c?: string }) => <>{Array.from({ length: n }, (_, i) => <rect key={i} className={c} x={x} y={y + i * gap} width={(w * (i === n - 1 ? last : W[(i + n) % W.length])) / 100} height={h} rx="1" />)}</>;
export function PageArt() {
  return (
    <svg className="art" viewBox="0 0 660 700" aria-hidden="true">
      <g transform="rotate(-7 300 360)">
        <rect className="under" x="78" y="66" width="420" height="590" rx="3" transform="rotate(3.500 288 360)" />
        <rect className="sheet-paper" x="78" y="56" width="420" height="590" rx="3" />
        <text className="name" x="104" y="116">Nuspaper</text>
        <rect className="ink" x="104" y="132" width="368" height="4" />
        <Lines x={104} y={143} w={120} n={1} last={100} />
        <Lines x={392} y={143} w={80} n={1} last={100} />
        <rect className="ink" x="104" y="164" width="232" height="13" rx="1" /><rect className="ink" x="104" y="184" width="176" height="13" rx="1" />
        <rect className="pic" x="104" y="210" width="232" height="140" />
        <path className="pic-line" d="M104 318 L140 296 L168 306 L204 262 L236 276 L272 238 L300 248 L336 222" />
        <path className="pic-fill" d="M104 350 V318 L140 296 L168 306 L204 262 L236 276 L272 238 L300 248 L336 222 V350 Z" />
        <Lines x={104} y={364} w={108} n={14} /><Lines x={228} y={364} w={108} n={14} last={80} />
        <rect className="hole" x="350" y="162" width="124" height="330" rx="4" />
        <rect className="rule" x="104" y="506" width="368" height="1.500" />
        <rect className="ink" x="104" y="518" width="96" height="9" rx="1" /><Lines x={104} y={537} w={108} n={9} />
        <rect className="ink" x="228" y="518" width="84" height="9" rx="1" /><Lines x={228} y={537} w={108} n={9} last={40} />
        <rect className="ink" x="352" y="518" width="104" height="9" rx="1" /><Lines x={352} y={537} w={120} n={9} last={70} />
      </g>
      <g className="lift"><g transform="rotate(3 508 330)">
        <rect className="card-shade" x="404" y="142" width="224" height="392" rx="14" />
        <rect className="card" x="396" y="130" width="224" height="392" rx="14" />
        <rect className="tick" x="416" y="154" width="46" height="8" rx="2" />
        <rect className="ink" x="416" y="174" width="180" height="15" rx="2" /><rect className="ink" x="416" y="196" width="164" height="15" rx="2" /><rect className="ink" x="416" y="218" width="108" height="15" rx="2" />
        <Lines x={416} y={250} w={184} n={7} gap={14} h={5.2} last={64} />
        <rect className="glow" x="412" y="356" width="190" height="46" rx="3" />
        <Lines x={416} y={362} w={184} n={3} gap={14} h={5.2} last={82} c="ln strong" />
        <Lines x={416} y={416} w={184} n={6} gap={14} h={5.2} last={46} />
      </g></g>
    </svg>
  );
}
