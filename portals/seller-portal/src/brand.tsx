/** Tessera: the fictitious vendor of this demo. An original mosaic-tile mark, colored only through theme variables. */
export function TesseraMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="1" width="10" height="10" rx="2.5" fill="var(--k-accent)" />
      <rect x="13" y="1" width="10" height="10" rx="2.5" fill="currentColor" opacity="0.9" />
      <rect x="1" y="13" width="10" height="10" rx="2.5" fill="currentColor" opacity="0.9" />
      <rect x="13" y="13" width="10" height="10" rx="5" fill="var(--k-accent)" />
    </svg>
  );
}
export function TesseraLogo({ light = false }: { light?: boolean }) {
  return (
    <span className={`pp-brand${light ? " pp-brand--light" : ""}`}>
      <TesseraMark size={24} />
      <span>Tessera</span>
    </span>
  );
}
