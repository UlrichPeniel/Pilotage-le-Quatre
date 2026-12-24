import { useEffect, useRef, useState } from 'react';
import { short, cfa, mon } from './ui.jsx';
const nice = (m) => { if (m <= 0) return 1; const q = m / 4, p = 10 ** Math.floor(Math.log10(q)); return [1, 1.5, 2, 2.5, 3, 4, 5, 10].map((x) => x * p).find((x) => x >= q * 0.999) * 4; };
function useWidth() { const r = useRef(), [w, set] = useState(0); useEffect(() => { const o = new ResizeObserver(([e]) => set(e.contentRect.width)); o.observe(r.current); return () => o.disconnect(); }, []); return [r, w]; }
// Une seule échelle. series : [{ k, l, c, type: 'line'|'bar'|'ref' }]
export function Chart({ data, series, x = (d) => mon(d.m, { month: 'short' }), full = (d) => mon(d.m), h = 240, now, fmt = cfa, tick = short, onPick, label }) {
  const [ref, w] = useWidth(); const [hi, setHi] = useState(null); const L = 46, R = 14, T = 16, B = 26; const bars = series.filter((s) => s.type === 'bar'); const max = nice(Math.max(4, ...data.flatMap((d) => series.map((s) => d[s.k] || 0)))); const iw = Math.max(10, w - L - R), bw = iw / data.length; const X = (i) => L + bw * (i + 0.5), Y = (v) => T + (h - T - B) * (1 - v / max); const step = Math.ceil(data.length / Math.max(1, Math.floor(iw / 44))); const last = data.findLastIndex((d) => series.some((s) => s.type === 'line' && d[s.k] != null));
  const move = (e) => { const r = e.currentTarget.getBoundingClientRect(); setHi(Math.max(0, Math.min(data.length - 1, Math.floor((e.clientX - r.left - L) / bw)))); };
  return <div className="chart" ref={ref}><div className="legend">{series.map((s) => <span key={s.k}><i className={s.type} style={{ '--c': s.c }} />{s.l}</span>)}</div>
    {w > 0 && <svg width={w} height={h} role="img" aria-label={label} onPointerMove={move} onPointerLeave={() => setHi(null)} onClick={() => hi != null && onPick?.(data[hi])} style={onPick ? { cursor: 'pointer' } : undefined}>
      {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={L} x2={w - R} y1={Y(max * t)} y2={Y(max * t)} className="grid" /><text x={L - 8} y={Y(max * t) + 4} textAnchor="end">{tick(max * t)}</text></g>)}
      {hi != null && <rect x={L + bw * hi} y={T} width={bw} height={h - T - B} className="hover" />}
      {data.map((d, i) => i % step === 0 && <text key={i} x={X(i)} y={h - 6} textAnchor="middle">{x(d)}</text>)}
      {bars.map((s, j) => { const b = Math.min(16, (bw * 0.7) / bars.length - 2); return data.map((d, i) => d[s.k] > 0 && <path key={s.k + i} fill={s.c} d={(() => { const x0 = X(i) - ((b + 2) * bars.length) / 2 + j * (b + 2) + 1, y = Y(d[s.k]), r = Math.min(4, b / 2, Y(0) - y); return `M${x0} ${Y(0)}V${y + r}q0 ${-r} ${r} ${-r}h${b - 2 * r}q${r} 0 ${r} ${r}V${Y(0)}z`; })()} />); })}
      {series.filter((s) => s.type !== 'bar').map((s) => { const pts = data.map((d, i) => (d[s.k] == null ? null : [X(i), Y(d[s.k])])).filter(Boolean); return pts.length > 0 && <polyline key={s.k} points={pts.map((p) => p.join()).join(' ')} fill="none" stroke={s.c} strokeWidth={s.type === 'ref' ? 1.5 : 2.5} strokeDasharray={s.type === 'ref' ? '2 5' : undefined} strokeLinejoin="round" strokeLinecap="round" />; })}
      {now && last >= 0 && series.filter((s) => s.type === 'line').map((s) => <circle key={s.k} cx={X(last)} cy={Y(data[last][s.k])} r="6" fill={s.c} className="ring" />)}
    </svg>}
    {hi != null && <div className="tip" style={{ left: Math.min(Math.max(0, X(hi) - 80), Math.max(0, w - 190)) }}><b>{full(data[hi])}</b>{series.map((s) => <span key={s.k}><i style={{ background: s.c }} />{s.l}<em>{data[hi][s.k] == null ? '–' : fmt(data[hi][s.k])}</em></span>)}</div>}
  </div>;
}
export const Ring = ({ v, size = 92, children }) => { const r = size / 2 - 7, c = 2 * Math.PI * r; return <div className="ringbox" style={{ width: size, height: size }}><svg width={size} height={size} aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={r} className="track" /><circle cx={size / 2} cy={size / 2} r={r} className="val" strokeDasharray={`${c * Math.max(0.001, Math.min(1, v || 0))} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} /></svg><div>{children}</div></div>; };
export const Spark = ({ data }) => { const m = Math.max(1, ...data); return <div className="spark" aria-hidden="true">{data.map((v, i) => <i key={i} style={{ height: `${Math.max(6, (v / m) * 100)}%` }} />)}</div>; };
