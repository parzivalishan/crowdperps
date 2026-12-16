'use client';

import { useEffect, useState } from 'react';
import { initials } from '@/lib/format';

// Which picture source works, remembered for the tab (and across reloads in
// it), so a page opened again shows the logo at once instead of retrying a
// missing file and then falling through to the next source each time.
const GOOD = 'crowdperps.img.ok.v1';
const BAD = 'crowdperps.img.bad.v1';
const good = new Map<string, string>();
const bad = new Set<string>();
let loaded = false;
const load = () => {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    for (const [k, v] of Object.entries(JSON.parse(sessionStorage.getItem(GOOD) ?? '{}') as Record<string, string>)) good.set(k, v);
    for (const s of JSON.parse(sessionStorage.getItem(BAD) ?? '[]') as string[]) bad.add(s);
  } catch {}
};
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const save = () => {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      // Bounded: the newest 800 entries of each.
      sessionStorage.setItem(GOOD, JSON.stringify(Object.fromEntries([...good].slice(-800))));
      sessionStorage.setItem(BAD, JSON.stringify([...bad].slice(-800)));
    } catch {}
  }, 500);
};

/** The first source not known to fail; the one that worked last time, if any. */
const pick = (key: string, list: string[]) => {
  load();
  const known = good.get(key);
  if (known && list.includes(known)) return known;
  return list.find((s) => !bad.has(s));
};

/**
 * A round picture. Tries each of [srcs] in turn (a missing icon falls through
 * to the next), then shows initials. The working source is remembered.
 */
export function Avatar({ srcs, name, size = 36 }: { srcs: (string | null | undefined)[]; name: string; size?: number }) {
  // Our own files (/logos/…), https, or a data: image (browser wallet icons).
  const list = srcs.filter(
    (s): s is string => !!s && (/^https:\/\//.test(s) || /^\/[A-Za-z0-9_/.-]+$/.test(s) || /^data:image\/(svg\+xml|png|webp|jpeg|gif);/.test(s)),
  );
  const key = list.join('|');
  const [src, setSrc] = useState<string | undefined>(() => pick(key, list));
  useEffect(() => setSrc(pick(key, list)), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            if (good.get(key) !== src) {
              good.set(key, src);
              save();
            }
          }}
          onError={() => {
            bad.add(src);
            save();
            setSrc(pick(key, list));
          }}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
