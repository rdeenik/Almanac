/** Original geometric illustrations (mosaic tiles and rings), colored only through theme variables. Stand-ins for an
 * illustration library. */
export function HeroArt() {
  const tiles = [[60, 70, 150, "var(--k-accent)", 34], [230, 70, 90, "var(--k-highlight)", 22], [230, 180, 90, "none", 22], [60, 240, 110, "var(--k-header-text)", 26]] as const;
  return (
    <svg viewBox="0 0 520 440" role="img" aria-label="Abstract mosaic artwork" className="art">
      <defs><clipPath id="hero-clip"><rect width="520" height="440" rx="24" /></clipPath></defs>
      <g clipPath="url(#hero-clip)">
        <rect width="520" height="440" fill="var(--k-header-bg)" />
        {[0, 1, 2, 3, 4].map((i) => <circle key={i} cx="430" cy="360" r={90 + i * 62} fill="none" stroke="var(--k-header-text)" strokeOpacity={0.12 + i * 0.02} />)}
        {tiles.map(([x, y, s, fill, r], i) => (
          <rect key={i} x={x} y={y} width={s} height={s} rx={r} fill={fill} fillOpacity={fill === "var(--k-header-text)" ? 0.85 : 1}
            stroke={fill === "none" ? "var(--k-accent)" : "none"} strokeWidth="3" />
        ))}
        <circle cx="400" cy="300" r="56" fill="none" stroke="var(--k-accent)" strokeWidth="3" />
        <circle cx="400" cy="300" r="20" fill="var(--k-accent)" />
      </g>
    </svg>
  );
}

const palettes = ["accent", "highlight", "surface-alt"] as const;
/** Small card art; `n` varies the composition so cards don't look identical. */
export function CardArt({ n = 0 }: { n?: number }) {
  const bg = palettes[n % 3];
  return (
    <svg viewBox="0 0 400 220" aria-hidden="true" className="art art--card">
      <rect width="400" height="220" fill={`var(--k-${bg})`} />
      <rect x={60 + n * 30} y="46" width="96" height="96" rx="22" fill="var(--k-header-bg)" fillOpacity="0.9" />
      <rect x={190 - n * 20} y="70" width="120" height="120" rx="28" fill="none" stroke="var(--k-header-bg)" strokeOpacity="0.5" strokeWidth="2" />
      <circle cx={340 - n * 20} cy="170" r="26" fill="var(--k-surface)" fillOpacity="0.8" />
    </svg>
  );
}
