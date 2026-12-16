/** The Crowd Perps mark: a rising line through three heads (the crowd). */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#c8ff3a" />
      <circle cx="9.5" cy="20.5" r="3.2" fill="#0d1203" />
      <circle cx="16" cy="15.5" r="3.2" fill="#0d1203" opacity="0.82" />
      <circle cx="22.5" cy="10.5" r="3.2" fill="#0d1203" opacity="0.64" />
      <path d="M6 25.5 L13 18.5 L18.5 21 L26.5 9" fill="none" stroke="#0d1203" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22.4 8.6 L26.8 8.6 L26.8 13" fill="none" stroke="#0d1203" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
