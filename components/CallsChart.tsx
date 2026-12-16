'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { Avatar } from './Avatar';
import { ago, price } from '@/lib/format';
import type { CallMarker, Post, TraderView } from '@/lib/types';

const UP = '#2ebd85';
const DOWN = '#f6465d';

interface Props {
  candles: { time: number; value: number }[];
  barSeconds: number;
  calls: CallMarker[];
  traders: Record<number, TraderView>;
  /** Source posts by message ID, for the hover card. */
  posts?: Record<string, Post>;
  /** Copy this call into the order ticket (your own margin and leverage). */
  onCopy?: (c: CallMarker) => void;
  /** Called with the calls on the bar the user tapped (empty to clear). */
  onPick: (calls: CallMarker[]) => void;
  /** The connected wallet's own position on this market, as lines. */
  lines?: { price: number; title: string; color: string }[];
  height?: number;
}

interface Bubble {
  key: string;
  x: number;
  y: number;
  call: CallMarker;
  more: number;
}

/** Avatars drawn at most; the rest fold into the nearest one's "+n". */
const MAX_BUBBLES = 40;

const VERB: Record<CallMarker['type'], string> = { open: 'Opened', increase: 'Added to', decrease: 'Trimmed', close: 'Closed' };

/**
 * One smooth line with a soft gradient (the consumer-perps look). Each
 * trader call sits on the chart as the trader's avatar, at the price and
 * time of the post, ringed green for a long and red for a short. Hover (or
 * tap) one for the post itself; tap a bar to list all its calls below.
 * At most three avatars per bar; the rest fold into "+n".
 */
export function CallsChart({ candles, barSeconds, calls, traders, posts = {}, onCopy, onPick, lines = [], height = 320 }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const byBar = useRef(new Map<number, CallMarker[]>());
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [readout, setReadout] = useState<string | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [hover, setHoverRaw] = useState<Bubble | null>(null);
  // A tapped avatar pins its card, so the mouse can travel to the card's
  // buttons across other avatars; tapping the chart or Escape unpins it.
  const [pinned, setPinned] = useState(false);
  const pinnedRef = useRef(false);
  pinnedRef.current = pinned;
  const setHover = (b: Bubble | null) => !pinnedRef.current && setHoverRaw(b);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (setPinned(false), setHoverRaw(null));
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const layoutRef = useRef<() => void>(() => {});

  // Create once.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const chart = createChart(el, {
      height,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#5b636e',
        attributionLogo: false,
      },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.18, bottom: 0.12 } },
      timeScale: { borderVisible: false, timeVisible: true, fixLeftEdge: true, fixRightEdge: true },
      crosshair: {
        mode: CrosshairMode.Magnet,
        horzLine: { visible: false, labelVisible: false },
        vertLine: { color: '#3a414b', style: LineStyle.Solid, labelVisible: false },
      },
      handleScale: false,
      handleScroll: false,
      autoSize: true,
    });
    const series = chart.addSeries(AreaSeries, {
      lineWidth: 2,
      priceLineVisible: true,
      priceLineStyle: LineStyle.Dotted,
      lastValueVisible: true,
      crosshairMarkerRadius: 5,
    });
    chartRef.current = chart;
    seriesRef.current = series;
    markersRef.current = createSeriesMarkers(series, []);

    chart.subscribeCrosshairMove((p) => {
      const d = p.seriesData.get(series) as { value?: number } | undefined;
      if (!p.time || d?.value === undefined) return setReadout(null);
      const t = new Date((p.time as number) * 1000);
      setReadout(`${price(d.value)}  ${t.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`);
    });
    chart.subscribeClick((p) => {
      const list = p.time ? byBar.current.get(p.time as number) : undefined;
      pickRef.current(list ?? []);
      setPinned(false);
      setHoverRaw(null);
    });
    const relayout = () => requestAnimationFrame(() => layoutRef.current());
    chart.timeScale().subscribeVisibleLogicalRangeChange(relayout);
    chart.timeScale().subscribeSizeChange(relayout);

    return () => {
      markersRef.current?.detach();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.applyOptions({ height });
  }, [height]);

  // Data and markers.
  useEffect(() => {
    const series = seriesRef.current;
    if (!series || candles.length === 0) return;
    const up = candles[candles.length - 1]!.value >= candles[0]!.value;
    const color = up ? UP : DOWN;
    series.applyOptions({
      lineColor: color,
      topColor: up ? 'rgba(46,189,133,0.28)' : 'rgba(246,70,93,0.28)',
      bottomColor: 'rgba(0,0,0,0)',
      priceLineColor: color,
    });
    series.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.value })));

    // Snap each call to the bar it happened in; calls outside the loaded
    // bars are left off rather than moved to the nearest one.
    const first = candles[0]!.time;
    const lastEnd = candles[candles.length - 1]!.time + barSeconds;
    const bars = new Set(candles.map((c) => c.time));
    const grouped = new Map<number, CallMarker[]>();
    for (const c of calls) {
      if (c.time < first || c.time >= lastEnd) continue;
      const bar = first + Math.floor((c.time - first) / barSeconds) * barSeconds;
      if (!bars.has(bar)) continue;
      const list = grouped.get(bar) ?? [];
      list.push(c);
      grouped.set(bar, list);
    }
    byBar.current = grouped;

    // Avatars instead of arrows: placed after the chart has laid out, and
    // again whenever it is resized.
    const values = new Map(candles.map((c) => [c.time, c.value]));
    layoutRef.current = () => {
      const chart = chartRef.current;
      const sr = seriesRef.current;
      if (!chart || !sr) return;
      const out: Bubble[] = [];
      const h = box.current?.clientHeight ?? height;
      // Newest first; a call that would land on top of one already placed
      // folds into that one's "+n", so a busy chart stays readable.
      const all = [...grouped.entries()].flatMap(([bar, list]) => list.map((c) => ({ bar, c }))).sort((p, q) => q.c.time - p.c.time);
      const MIN = 20;
      for (const { bar, c } of all) {
        const x = chart.timeScale().timeToCoordinate(bar as UTCTimestamp);
        const y0 = sr.priceToCoordinate(c.price ?? values.get(bar) ?? 0);
        if (x === null || y0 === null) continue;
        const y = Math.max(14, Math.min(h - 40, y0));
        const near = out.find((o) => Math.abs(o.x - x) < MIN && Math.abs(o.y - y) < MIN);
        if (near) {
          near.more++;
          continue;
        }
        if (out.length >= MAX_BUBBLES) continue;
        out.push({ key: `${c.id}`, x, y, call: c, more: 0 });
      }
      setBubbles(out);
    };
    markersRef.current?.setMarkers([] as SeriesMarker<Time>[]);
    chartRef.current?.timeScale().fitContent();
    requestAnimationFrame(() => layoutRef.current());
  }, [candles, barSeconds, calls, traders, height]);

  // Your entry and liquidation, as dashed lines with a label on the axis.
  const linesKey = JSON.stringify(lines);
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const made: IPriceLine[] = (JSON.parse(linesKey) as NonNullable<Props['lines']>).map((l) =>
      series.createPriceLine({
        price: l.price,
        color: l.color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: l.title,
      }),
    );
    return () => made.forEach((m) => series.removePriceLine(m));
  }, [linesKey]);

  const card = hover ? <PostCard b={hover} onCopy={onCopy} t={traders[hover.call.traderId]} post={hover.call.messageId ? posts[hover.call.messageId] : undefined} /> : null;
  return (
    <div className="chartwrap" onMouseLeave={() => setHover(null)}>
      {readout && <div className="readout">{readout}</div>}
      <div ref={box} style={{ width: '100%', height }} />
      <div className="bubbles">
        {bubbles.map((b) => {
          const t = traders[b.call.traderId];
          const long = b.call.direction === 'long';
          const closing = b.call.type === 'close' || b.call.type === 'decrease';
          return (
            <button
              key={b.key}
              className={`bubble ${long ? 'long' : 'short'} ${closing ? 'closing' : ''} ${hover?.key === b.key ? 'on' : ''}`}
              style={{ left: b.x, top: b.y }}
              onMouseEnter={() => setHover(b)}
              onFocus={() => setHover(b)}
              onClick={(e) => (e.stopPropagation(), setHoverRaw(b), setPinned(true), pickRef.current([b.call]))}
              aria-label={`${t?.name ?? 'Trader'} ${VERB[b.call.type].toLowerCase()} ${b.call.direction}`}
            >
              <Avatar srcs={[t?.avatarUrl]} name={t?.name ?? '?'} size={26} />
              <i className="bubble-dir">{closing ? '×' : long ? '▲' : '▼'}</i>
              {b.more > 0 && <span className="bubble-more">+{b.more}</span>}
            </button>
          );
        })}
      </div>
      {card}
    </div>
  );
}

/** The hover card: who, what, where, and the post's own words. */
function PostCard({ b, t, post, onCopy }: { b: Bubble; t: TraderView | undefined; post: Post | undefined; onCopy?: (c: CallMarker) => void }) {
  const c = b.call;
  const left = b.x > (typeof window !== 'undefined' ? Math.min(window.innerWidth, 900) / 2 : 300);
  return (
    <div className="postcard" style={{ top: Math.max(8, Math.min(b.y - 20, 40)), ...(left ? { right: `calc(100% - ${b.x - 18}px)` } : { left: b.x + 22 }) }}>
      <div className="postcard-head">
        <Avatar srcs={[t?.avatarUrl]} name={t?.name ?? '?'} size={30} />
        <div className="grow">
          <b>{t?.name ?? 'Unknown trader'}</b>
          <div className="sub" style={{ margin: 0 }}>
            {t?.handle ? `@${t.handle.replace(/^@/, '')} · ` : ''}
            {post?.platform === 'X' ? 'X' : post?.platform === 'TELEGRAM' ? 'Telegram' : (t?.platform ?? '')}
          </div>
        </div>
        <span className={`side ${c.direction}`}>{VERB[c.type]} {c.direction}</span>
      </div>
      {post?.text && <p className="postcard-text">{post.text}</p>}
      {post?.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="postcard-img" src={post.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
      )}
      <div className="postcard-foot">
        <span className="mono">{price(c.price)}</span>
        <span>{ago(new Date(c.time * 1000).toISOString())}</span>
        {t?.winRate30d != null && <span>{t.winRate30d.toFixed(0)}% win · 30d</span>}
        {c.inferred && <span className="tag" style={{ margin: 0 }}>inferred</span>}
      </div>
      {!post && <p className="sub" style={{ margin: '6px 0 0' }}>The post itself is not public.</p>}
      <div className="postcard-actions">
        {post?.url && <a className="btn secondary small" href={post.url} target="_blank" rel="noreferrer noopener">Open post ↗</a>}
        {onCopy && (c.type === 'open' || c.type === 'increase') && (
          <button className="btn small" onClick={() => onCopy(c)}>Copy {c.direction}</button>
        )}
      </div>
    </div>
  );
}
