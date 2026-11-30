import type { ReactNode } from "react";

/** Simple stroke icons in currentColor. Placeholders for the official brand icon set. */
const I = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const Search = () => <I><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></I>;
export const Bell = () => <I><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 20a2 2 0 0 0 4 0" /></I>;
export const User = () => <I><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></I>;
export const Chat = () => <I><path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12Z" /></I>;
export const Menu = () => <I><path d="M4 7h16M4 12h16M4 17h16" /></I>;
export const Deal = () => <I size={26}><path d="M3 12l4-4 4 3 4-5 6 6" /><path d="M3 20h18" /></I>;
export const Quote = () => <I size={26}><path d="M7 3h8l4 4v14H7z" /><path d="M15 3v4h4M10 12h6M10 16h6" /></I>;
export const Tag = () => <I size={26}><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.2" /></I>;
export const Toolbox = () => <I size={26}><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M9 8V5h6v3M3 13h18" /></I>;
export const Cap = () => <I size={26}><path d="m2 9 10-5 10 5-10 5z" /><path d="M6 11.5V16c3 2.5 9 2.5 12 0v-4.5" /></I>;
export const Help = () => <I size={26}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" /></I>;
export const Arrow = () => <I size={16}><path d="M5 12h14M13 6l6 6-6 6" /></I>;
