import type { ReactElement } from 'react';

const AMBER = '#f5b301';
const ORANGE = '#ff7a1a';
const LINE = 'rgba(190, 226, 248, 0.55)';
const FAINT = 'rgba(190, 226, 248, 0.28)';

/** A zig-zag of crossing members between two lines, the way a crane's mast and jib are built. */
function lattice(from: number, to: number, step: number, a: number, b: number, vertical: boolean): string {
  const points: string[] = [];
  let flip = false;
  for (let at = from; (from < to ? at <= to : at >= to); at += from < to ? step : -step) {
    const across = flip ? b : a;
    points.push(vertical ? `${across},${at}` : `${at},${across}`);
    flip = !flip;
  }
  return points.join(' ');
}

/**
 * A building going up beside a tower crane, drawn as a blueprint over a dawn sky: the picture behind the sign-in page. Pure drawing, no
 * pictures to download, so it is there at once even on a poor connection on site.
 */
export function SiteScene({ className = '', fit = 'meet' }: { className?: string; fit?: 'meet' | 'slice' }): ReactElement {
  const floorY = [520, 440, 360, 280, 200];
  const columns = [340, 430, 520, 610];
  const bays = columns.slice(0, -1);

  return (
    <svg viewBox="0 20 800 580" preserveAspectRatio={`xMidYMax ${fit}`} aria-hidden="true" focusable="false" className={className}>
      <defs>
        <radialGradient id="site-dawn" gradientUnits="userSpaceOnUse" cx="620" cy="500" r="340">
          <stop offset="0" stopColor="#38a9e8" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#1b6fb8" stopOpacity="0.2" />
          <stop offset="1" stopColor="#0e1438" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="-2000" y="-400" width="4800" height="1100" fill="url(#site-dawn)" />

      {/* the neighbours, far off */}
      <g fill="rgba(120, 175, 220, 0.14)">
        <rect x="660" y="360" width="60" height="160" />
        <rect x="716" y="410" width="70" height="110" />
        <rect x="60" y="430" width="70" height="90" />
        <rect x="120" y="390" width="46" height="130" />
      </g>

      {/* the ground */}
      <rect x="-2000" y="520" width="4800" height="400" fill="#090d29" />
      <line x1="-2000" y1="520" x2="2800" y2="520" stroke={LINE} strokeWidth="1.5" />

      {/* the building: slabs, columns, glass and an open top floor */}
      <g stroke={LINE} strokeWidth="2" fill="none">
        {columns.map((x) => (
          <line key={x} x1={x} y1="520" x2={x} y2="200" />
        ))}
      </g>
      {floorY.slice(1).map((y) => (
        <rect key={y} x="326" y={y} width="298" height="8" fill="rgba(190, 226, 248, 0.5)" />
      ))}
      {floorY.slice(0, 3).flatMap((y, level) =>
        bays.map((x, bay) => {
          const lit = (level + bay) % 3 === 0;
          return <rect key={`${level}-${bay}`} x={x + 6} y={y - 72} width="78" height="64" fill={lit ? 'rgba(255, 214, 102, 0.55)' : 'rgba(110, 196, 240, 0.16)'} stroke={lit ? 'rgba(255, 214, 102, 0.9)' : FAINT} strokeWidth="1" />;
        }),
      )}
      {/* the open top floor: bracing, and the rebar still waiting to be cast */}
      <g stroke={FAINT} strokeWidth="1.5">
        <line x1="340" y1="280" x2="430" y2="208" />
        <line x1="430" y1="280" x2="340" y2="208" />
        <line x1="520" y1="280" x2="610" y2="208" />
        <line x1="610" y1="280" x2="520" y2="208" />
      </g>
      <g stroke={AMBER} strokeWidth="2" strokeDasharray="5 4">
        {columns.map((x) => (
          <line key={x} x1={x} y1="200" x2={x} y2="168" />
        ))}
      </g>

      {/* scaffolding along the left of the building */}
      <g stroke={FAINT} strokeWidth="1.5" fill="none">
        <line x1="296" y1="520" x2="296" y2="290" />
        <line x1="322" y1="520" x2="322" y2="290" />
        {[520, 440, 360, 290].map((y) => (
          <line key={y} x1="292" y1={y} x2="326" y2={y} />
        ))}
        <polyline points="296,520 322,440 296,360 322,290" />
        <polyline points="322,520 296,440 322,360" />
      </g>

      {/* the tower crane */}
      <g stroke={AMBER} strokeWidth="2" fill="none">
        <line x1="239" y1="520" x2="239" y2="84" />
        <line x1="261" y1="520" x2="261" y2="84" />
        <polyline points={lattice(520, 90, 26, 239, 261, true)} strokeWidth="1.2" />
        <line x1="150" y1="84" x2="560" y2="84" />
        <line x1="150" y1="96" x2="560" y2="96" />
        <polyline points={lattice(150, 560, 26, 84, 96, false)} strokeWidth="1.2" />
        <polyline points="239,84 250,36 261,84" />
        <line x1="250" y1="36" x2="560" y2="84" strokeWidth="1" />
        <line x1="250" y1="36" x2="150" y2="84" strokeWidth="1" />
        {/* the hook and what it carries */}
        <line x1="470" y1="96" x2="470" y2="222" stroke="rgba(255, 255, 255, 0.7)" strokeWidth="1.2" />
        <line x1="470" y1="222" x2="446" y2="246" stroke="rgba(255, 255, 255, 0.7)" strokeWidth="1.2" />
        <line x1="470" y1="222" x2="494" y2="246" stroke="rgba(255, 255, 255, 0.7)" strokeWidth="1.2" />
      </g>
      <rect x="226" y="62" width="48" height="22" fill={AMBER} />
      <rect x="150" y="96" width="38" height="30" fill={AMBER} />
      <rect x="454" y="84" width="32" height="12" fill={AMBER} />
      <rect x="440" y="246" width="60" height="14" fill="rgba(255, 255, 255, 0.85)" />

      {/* a blueprint's dimension lines */}
      <g stroke={LINE} strokeWidth="1" fill="rgba(190, 226, 248, 0.8)" fontFamily="ui-monospace, monospace" fontSize="13">
        <line x1="648" y1="200" x2="648" y2="520" strokeDasharray="4 3" />
        <line x1="640" y1="200" x2="656" y2="200" />
        <line x1="640" y1="520" x2="656" y2="520" />
        <text x="660" y="366" stroke="none">14.20 m</text>
        <line x1="340" y1="552" x2="610" y2="552" strokeDasharray="4 3" />
        <line x1="340" y1="545" x2="340" y2="559" />
        <line x1="610" y1="545" x2="610" y2="559" />
        <text x="440" y="574" stroke="none">9.00 m</text>
      </g>

      {/* site cones */}
      {[96, 130].map((x) => (
        <g key={x}>
          <polygon points={`${x - 11},520 ${x},486 ${x + 11},520`} fill={ORANGE} />
          <rect x={x - 7} y="500" width="14" height="5" fill="#ffffff" />
          <rect x={x - 14} y="518" width="28" height="4" fill="#ffffff" />
        </g>
      ))}
    </svg>
  );
}
