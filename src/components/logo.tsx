/** The bag logo: a dark flap with a clasp. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M10 11V9a6 6 0 0 1 12 0v2" fill="none" stroke="var(--primary)" strokeWidth="2.5" />
      <path d="M5 11h22l2 14a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill="var(--primary)" />
      <path d="M4.5 15q11.5 9 23 0" fill="none" stroke="var(--bg)" strokeWidth="2" />
      <circle cx="16" cy="20" r="2.5" fill="var(--bg)" />
    </svg>
  );
}
