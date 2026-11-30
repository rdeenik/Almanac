/** PurpleStar: the fictitious vendor of this demo. A five-point star mark in the brand purple (the theme's brand token). */
export function PurpleStarMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 1.6l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.7l-6.4 3.5L7 14.1l-5.3-5 7.2-.9z" fill="var(--k-brand)" stroke="var(--k-brand)" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}
export function PurpleStarLogo({ light = false }: { light?: boolean }) {
  return (
    <span className={`pp-brand${light ? " pp-brand--light" : ""}`}>
      <PurpleStarMark size={24} />
      <span>PurpleStar</span>
    </span>
  );
}
