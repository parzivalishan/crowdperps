// Small stroke icons, drawn here so the app ships no icon font.
type P = { size?: number };
const base = (size = 20) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
});

export const Plus = ({ size }: P) => (<svg {...base(size)}><path d="M12 5v14M5 12h14" /></svg>);
export const Download = ({ size }: P) => (<svg {...base(size)}><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" /></svg>);
export const Browser = ({ size }: P) => (<svg {...base(size)}><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18M7 6.5h.01M10 6.5h.01" /></svg>);
export const Link2 = ({ size }: P) => (<svg {...base(size)}><path d="M9 15 15 9" /><path d="M11 6.5 12.5 5a4.24 4.24 0 0 1 6 6L17 12.5M13 17.5 11.5 19a4.24 4.24 0 0 1-6-6L7 11.5" /></svg>);
export const Chevron = ({ size }: P) => (<svg {...base(size)}><path d="m9 6 6 6-6 6" /></svg>);
export const Back = ({ size }: P) => (<svg {...base(size)}><path d="m15 6-6 6 6 6" /></svg>);
export const Search = ({ size }: P) => (<svg {...base(size)}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></svg>);
export const Shield = ({ size }: P) => (<svg {...base(size)}><path d="M12 3 5 6v6c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>);
export const Copy = ({ size }: P) => (<svg {...base(size)}><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>);
export const Check = ({ size }: P) => (<svg {...base(size)}><path d="m5 12 5 5 9-10" /></svg>);
export const Eye = ({ size }: P) => (<svg {...base(size)}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>);
export const Lock = ({ size }: P) => (<svg {...base(size)}><rect x="4" y="10" width="16" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>);
export const Power = ({ size }: P) => (<svg {...base(size)}><path d="M12 3v8" /><path d="M6.4 6.4a8 8 0 1 0 11.2 0" /></svg>);
export const WalletIcon = ({ size }: P) => (<svg {...base(size)}><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" /><rect x="4" y="8" width="16" height="11" rx="2.5" /><path d="M16 13.5h.01" /></svg>);
export const Chart = ({ size }: P) => (<svg {...base(size)}><path d="M4 19h16" /><path d="m5 15 4-5 4 3 6-7" /></svg>);
export const QrIcon = ({ size }: P) => (<svg {...base(size)}><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2M20 14v.01M18 18h2v2M14 20h2" /></svg>);
export const External = ({ size }: P) => (<svg {...base(size)}><path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" /></svg>);
export const Close = ({ size }: P) => (<svg {...base(size)}><path d="M6 6l12 12M18 6 6 18" /></svg>);
export const SendIcon = ({ size }: P) => (<svg {...base(size)}><path d="M12 19V5m0 0-6 6m6-6 6 6" /></svg>);
export const Edit = ({ size }: P) => (<svg {...base(size)}><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg>);
export const Trash = ({ size }: P) => (<svg {...base(size)}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>);
export const Swap = ({ size }: P) => (<svg {...base(size)}><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>);
export const Share = ({ size }: P) => (<svg {...base(size)}><path d="M12 15V4m0 0L8 8m4-4 4 4" /><path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>);
export const Paste = ({ size }: P) => (<svg {...base(size)}><rect x="6" y="5" width="12" height="16" rx="2" /><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1" /></svg>);
export const UserIcon = ({ size }: P) => (<svg {...base(size)}><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></svg>);
