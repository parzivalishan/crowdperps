// Take-profit and stop-loss levels written in a trader's post, e.g.
// "TP: 43500 - 42700 - 42000  SL: 45700" or "target 72k, stop 64.5k".
// Only levels on the right side of the entry and within 60% of it are kept,
// so a date, a leverage or a percentage is not read as a price.

const NUM = String.raw`\$?\s*([0-9][0-9,]*(?:\.[0-9]+)?\s*[kK]?)`;
const TP_RE = new RegExp(String.raw`\b(?:tp\s*1?|t\.p\.|take[\s-]?profits?|targets?\s*1?|tgt\s*1?)\b\s*[:=@\-–]*\s*` + NUM, 'i');
const SL_RE = new RegExp(String.raw`\b(?:sl|s\.l\.|stop[\s-]?loss|stop|invalidation|inval)\b\s*[:=@\-–]*\s*` + NUM, 'i');

function num(raw: string | undefined): number | null {
  if (!raw) return null;
  let s = raw.replace(/[\s$]/g, '');
  const k = /k$/i.test(s);
  if (k) s = s.slice(0, -1);
  // "43,500" is a thousands separator; "0,85" (two digits or fewer after) is a decimal comma.
  s = /,\d{3}(?!\d)/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  const v = Number(s) * (k ? 1000 : 1);
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function exitsFromPost(text: string | null | undefined, direction: 'long' | 'short', entry: number | null): { tp: number | null; sl: number | null } {
  if (!text || !entry || !(entry > 0)) return { tp: null, sl: null };
  const near = (v: number | null) => (v !== null && Math.abs(v - entry) / entry <= 0.6 ? v : null);
  let tp = near(num(text.match(TP_RE)?.[1]));
  let sl = near(num(text.match(SL_RE)?.[1]));
  const long = direction === 'long';
  if (tp !== null && (long ? tp <= entry : tp >= entry)) tp = null;
  if (sl !== null && (long ? sl >= entry : sl <= entry)) sl = null;
  return { tp, sl };
}
