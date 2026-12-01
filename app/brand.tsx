// Luméra brand: monogram "L" with a leaf growing from the stem, and a spaced serif wordmark.

import { useId } from "react";

export const BRAND = "Luméra";

export function Mark({ size = 28, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" fill="currentColor" aria-hidden>
      <defs>
        <mask id={`leaf-${id}`} maskUnits="userSpaceOnUse">
          <rect width="64" height="64" fill="#fff" />
          <path d="M26.5 32.4 C 33 26, 40 19, 47.5 10.6" stroke="#000" strokeWidth="1.2" fill="none" strokeLinecap="round" />
        </mask>
      </defs>
      <path d="M17 9 L27 9 L27 9.9 C24.6 10.1 24 10.8 24 13 L24 50.6 L41 50.6 C45.8 50.6 48.2 48.6 50.4 43.6 L51.4 43.8 L49.6 52 L17 52 L17 51.1 C19.4 50.9 20 50.2 20 48 L20 13 C20 10.8 19.4 10.1 17 9.9 Z" />
      <path d="M24.6 34 C 26 20, 36 11, 50 8 C 49 22, 40 31.5, 24.6 34 Z" mask={`url(#leaf-${id})`} />
    </svg>
  );
}

/** Mark + LUMÉRA wordmark, optionally with a spaced tagline underneath. */
export function Logo({ size = 26, tagline, className = "" }: { size?: number; tagline?: string; className?: string }) {
  return (
    <span className={`logo ${className}`}>
      <Mark size={size} className="logo-mark" />
      <span className="logo-text">
        <span className="logo-word">LUMÉRA</span>
        {tagline && <span className="logo-tag">{tagline}</span>}
      </span>
    </span>
  );
}
