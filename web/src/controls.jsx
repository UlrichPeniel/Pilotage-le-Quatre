// Commandes dessinées pour le logiciel : listes déroulantes, dates, heures et nombres.
// Aucune ne s'appuie sur l'apparence du navigateur ou du système.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addMonths, monthEnd } from '../../core/calc.js';
import { parseDate, parseTime } from '../../core/sheet.js';
import { useApp, Icon, mon, dt } from './ui.jsx';

const plain = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fr = (d) => (d ? d.split('-').reverse().join('/') : '');

// Panneau flottant accroché à une commande. Sur téléphone, il s'ouvre en bas de l'écran.
function Float({ at, onClose, children, label, className = '', wide }) {
  const ref = useRef(); const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const place = () => { const a = at.current?.getBoundingClientRect(), el = ref.current; if (!a || !el) return; if (innerWidth <= 700) return setPos({ phone: true }); if (a.bottom < 0 || a.top > innerHeight) return onClose(); const w = wide || Math.max(a.width, 210), h = el.scrollHeight, below = innerHeight - a.bottom - 14, above = a.top - 14, up = below < Math.min(h, 300) && above > below; setPos({ left: Math.max(10, Math.min(a.left, innerWidth - w - 10)), width: w, maxHeight: Math.min(360, up ? above : below), ...(up ? { bottom: innerHeight - a.top + 6 } : { top: a.bottom + 6 }) }); };
    place(); const out = (e) => { if (!ref.current?.contains(e.target) && !at.current?.contains(e.target)) onClose(); }; const move = (e) => { if (!ref.current?.contains(e.target)) place(); };
    addEventListener('pointerdown', out, true); addEventListener('resize', place); addEventListener('scroll', move, true); return () => { removeEventListener('pointerdown', out, true); removeEventListener('resize', place); removeEventListener('scroll', move, true); };
  }, []);
  const { phone, ...style } = pos || { visibility: 'hidden' };
  return createPortal(<>{phone && <div className="veil low" />}<div ref={ref} className={`float ${phone ? 'phone' : ''} ${className}`} style={style} aria-label={label} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>{children}</div></>, document.body);
}

// options : [[valeur, libellé], ...]
export function Select({ id, value, onChange, options, placeholder = 'Choisir', empty, label, mini, disabled, className = '' }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [at, setAt] = useState(0); const btn = useRef(), list = useRef(), type = useRef({ s: '', t: 0 }); const uid = useId();
  const all = empty == null ? options : [['', empty], ...options]; const cur = all.find(([k]) => String(k) === String(value ?? '')); const search = options.length > 8; const shown = q ? all.filter(([, l]) => plain(l).includes(plain(q))) : all;
  const show = () => { if (disabled) return; setQ(''); setAt(Math.max(0, all.indexOf(cur))); setOpen(true); }; const hide = (back = true) => { setOpen(false); if (back) btn.current?.focus(); }; const pick = (o) => { if (!o) return; hide(); if (String(o[0]) !== String(value ?? '')) onChange(o[0]); };
  useEffect(() => { if (open) list.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at, open, q]);
  const key = (e) => {
    if (!open) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(); } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) jump(e.key, true); return; }
    const n = shown.length; const to = { ArrowDown: Math.min(n - 1, at + 1), ArrowUp: Math.max(0, at - 1), Home: 0, End: n - 1 }[e.key];
    if (to != null) { e.preventDefault(); setAt(to); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); pick(shown[at]); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); hide(); } else if (e.key === 'Tab') hide(); else if (!search && e.key === ' ') { e.preventDefault(); pick(shown[at]); } else if (!search && e.key.length === 1) jump(e.key);
  };
  const jump = (c, closed) => { const t = type.current, now = Date.now(); t.s = now - t.t > 700 ? c : t.s + c; t.t = now; const i = all.findIndex(([, l]) => plain(l).startsWith(plain(t.s))); if (i >= 0) { if (closed) onChange(all[i][0]); else setAt(i); } };
  // Échap ferme la liste sans fermer la fenêtre qui la contient.
  useEffect(() => { const el = btn.current; const k = (e) => { if (open && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') hide(); else pick(shown[at]); } }; el.addEventListener('keydown', k); return () => el.removeEventListener('keydown', k); });
  return <><button type="button" ref={btn} id={id} disabled={disabled} className={`pick ${mini ? 'mini' : ''} ${cur && cur[0] !== '' ? '' : 'void'} ${className}`} role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${uid}l`} aria-activedescendant={open && !search ? `${uid}${at}` : undefined} aria-label={label ? `${label} : ${cur?.[1] ?? placeholder}` : undefined} onClick={() => (open ? hide() : show())} onKeyDown={key}><span>{cur?.[1] ?? placeholder}</span><Icon n="chevron" s={16} /></button>
    {open && <Float at={btn} onClose={() => hide(false)}>{search && <label className="find"><Icon n="search" s={16} /><input autoFocus={innerWidth > 700} aria-label="Rechercher dans la liste" placeholder="Rechercher" value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={key} aria-activedescendant={`${uid}${at}`} /></label>}
      <div className="options" role="listbox" id={`${uid}l`} ref={list} aria-label={label || placeholder}>{shown.map((o, i) => <div key={o[0]} id={`${uid}${i}`} role="option" aria-selected={o === cur} data-value={o[0]} className={`${i === at ? 'at' : ''} ${o[0] === '' ? 'none' : ''}`} onPointerMove={() => i !== at && setAt(i)} onClick={() => pick(o)}><span>{o[1]}</span>{o === cur && <Icon n="check" s={16} />}</div>)}</div>{!shown.length && <p className="mute">Aucun résultat</p>}</Float>}</>;
}

export function Month({ value, onPick, marks = {}, start }) {
  const { today } = useApp(); const [m, setM] = useState((start || value || today).slice(0, 7)), [year, setYear] = useState(false); const first = m + '-01', lead = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7, n = +monthEnd(m).slice(8); const go = (d) => setM(addMonths(first, d * (year ? 12 : 1)).slice(0, 7)); const y = m.slice(0, 4);
  return <div className="month"><header><h2><button type="button" aria-expanded={year} aria-label={`${mon(m)}, choisir un autre mois`} onClick={() => setYear(!year)}>{year ? y : mon(m).replace(/^./, (x) => x.toUpperCase())}<Icon n="chevron" s={15} /></button></h2><button type="button" className="round sm" aria-label={year ? 'Année précédente' : 'Mois précédent'} onClick={() => go(-1)}><Icon n="left" s={15} /></button><button type="button" className="round sm" aria-label={year ? 'Année suivante' : 'Mois suivant'} onClick={() => go(1)}><Icon n="right" s={15} /></button></header>
    {year ? <div className="grid3">{Array.from({ length: 12 }, (_, i) => { const k = `${y}-${String(i + 1).padStart(2, '0')}`; return <button type="button" key={k} aria-pressed={k === m} onClick={() => { setM(k); setYear(false); }}>{mon(k, { month: 'short' })}</button>; })}</div>
      : <div className="grid7">{['lu', 'ma', 'me', 'je', 've', 'sa', 'di'].map((d) => <small key={d}>{d}</small>)}{Array.from({ length: lead }, (_, i) => <span key={'x' + i} />)}{Array.from({ length: n }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, '0')}`; return <button type="button" key={d} className={`${d === today ? 'now' : ''} ${marks[d] ? 'has' : ''}`} aria-pressed={value === d} aria-label={`${dt(d, { day: 'numeric', month: 'long' })}${marks[d] ? `, ${marks[d]} éléments` : ''}`} onClick={() => onPick(d)}>{i + 1}</button>; })}</div>}</div>;
}

// Saisie au clavier (24/12/2026 ou 14:30) ou choix dans le panneau.
function Typed({ id, value, show, parse, onChange, label, mini, disabled, icon, hint, panel, wide }) {
  const [open, setOpen] = useState(false), [txt, setTxt] = useState(null); const box = useRef(), inp = useRef(); const bad = txt != null && txt.trim() && !parse(txt);
  const commit = () => { if (txt == null) return; const t = txt.trim(); if (!t) { if (value) onChange(''); } else { const v = parse(t); if (v && v !== value) onChange(v); } setTxt(null); };
  useEffect(() => { const el = box.current; const k = (e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }; el.addEventListener('keydown', k); return () => el.removeEventListener('keydown', k); });
  return <span ref={box} className={`typed ${mini ? 'mini' : ''} ${bad ? 'bad' : ''}`}><input ref={inp} id={id} type="text" inputMode="numeric" autoComplete="off" disabled={disabled} aria-label={label} aria-invalid={!!bad} placeholder={hint} value={txt ?? show(value)} onChange={(e) => { setTxt(e.target.value); const v = parse(e.target.value.trim()); if (v && e.target.value.trim().length >= hint.length) onChange(v); }} onBlur={commit} onClick={() => setOpen(true)} onKeyDown={(e) => { if (e.key === 'Enter') { commit(); setOpen(false); } else if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); } else if (e.key === 'Tab') setOpen(false); }} /><button type="button" tabIndex={-1} disabled={disabled} aria-label="Ouvrir le choix" onClick={() => setOpen(!open)}><Icon n={icon} s={17} /></button>
    {open && <Float at={box} wide={wide} label={label} onClose={() => setOpen(false)}>{panel((v, stay) => { setTxt(null); onChange(v); if (!stay) { setOpen(false); inp.current?.focus(); } })}</Float>}</span>;
}
export function DatePick(p) {
  const { today } = useApp();
  return <Typed {...p} show={fr} parse={parseDate} hint="jj/mm/aaaa" icon="cal" wide={292} panel={(set) => <><Month key={p.value} value={p.value} onPick={set} /><div className="row sp"><button type="button" className="btn ghost" onClick={() => set('')}>Effacer</button><button type="button" className="btn" onClick={() => set(today)}>Aujourd’hui</button></div></>} />;
}
const two = (n) => String(n).padStart(2, '0');
export function TimePick(p) {
  const [h, m] = (p.value || '').split(':'); const Col = ({ list, on, cur, l }) => { const r = useRef(); useLayoutEffect(() => { const el = r.current, x = el.querySelector('[aria-selected=true]'); if (x) el.scrollTop = x.offsetTop - el.offsetTop - 70; }, []); return <div className="options" role="listbox" aria-label={l} ref={r}>{list.map((x) => <div key={x} role="option" tabIndex={-1} aria-selected={x === cur} onClick={() => on(x)}><span>{x}</span></div>)}</div>; };
  return <Typed {...p} show={(v) => v || ''} parse={parseTime} hint="hh:mm" icon="clock" wide={190} panel={(set) => <div className="clock"><div><small>Heure</small><Col l="Heure" cur={h} list={Array.from({ length: 24 }, (_, i) => two(i))} on={(x) => set(`${x}:${m || '00'}`, true)} /></div><div><small>Minutes</small><Col l="Minutes" cur={m} list={Array.from({ length: 12 }, (_, i) => two(i * 5))} on={(x) => set(`${h || '09'}:${x}`)} /></div></div>} />;
}
// Nombre avec boutons moins et plus.
export function NumberPick({ id, value, onChange, min, step = 1, disabled, label }) {
  const by = (d) => { const n = Math.round(((Number(value) || 0) + d * step) * 100) / 100; onChange(String(min != null ? Math.max(min, n) : n)); };
  return <span className="typed num2"><input id={id} type="number" step="any" min={min} aria-label={label} autoComplete="off" disabled={disabled} value={value ?? ''} onChange={(e) => onChange(e.target.value)} /><button type="button" tabIndex={-1} aria-label="Diminuer" disabled={disabled} onClick={() => by(-1)}><Icon n="minus" s={15} /></button><button type="button" tabIndex={-1} aria-label="Augmenter" disabled={disabled} onClick={() => by(1)}><Icon n="plus" s={15} /></button></span>;
}

// Couleur : code saisi ou choisi dans le nuancier.
const toHsv = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const v = Math.max(r, g, b), d = v - Math.min(r, g, b); const h = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, v ? d / v : 0, v]; };
const toHex = ([h, s, v]) => '#' + [5, 3, 1].map((n) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0'); }).join('');
export function ColorPick({ id, value, onChange, label, disabled }) {
  const [open, setOpen] = useState(false), [txt, setTxt] = useState(null), [hsv, setHsv] = useState([20, 0.7, 0.6]); const box = useRef(); const good = (t) => /^#[0-9a-f]{6}$/i.test(t); const read = (t) => { const x = t.trim().replace(/^#?/, '#'); return good(x) ? x.toLowerCase() : null; };
  const show = () => { if (disabled) return; if (good(value || '')) setHsv(toHsv(value)); setOpen(true); }; const set = (n) => { setHsv(n); setTxt(null); onChange(toHex(n)); };
  useEffect(() => { const el = box.current; const k = (e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }; el.addEventListener('keydown', k); return () => el.removeEventListener('keydown', k); });
  const drag = (fn) => ({ onPointerDown: (e) => { e.preventDefault(); const el = e.currentTarget; el.setPointerCapture(e.pointerId); const at = (x) => { const r = el.getBoundingClientRect(); fn(Math.min(1, Math.max(0, (x.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (x.clientY - r.top) / r.height))); }; at(e); el.onpointermove = at; el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; }; } });
  const arrows = (fn) => (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { e.preventDefault(); fn(...d); } }; const lim = (x) => Math.min(1, Math.max(0, x)); const [h, s, v] = hsv;
  return <span ref={box} className={`typed color ${txt != null && txt.trim() && !read(txt) ? 'bad' : ''}`}><button type="button" className="swatch" disabled={disabled} aria-label={`${label || 'Couleur'} : ouvrir le nuancier`} aria-expanded={open} style={good(value || '') ? { background: value } : undefined} onClick={() => (open ? setOpen(false) : show())} /><input id={id} type="text" autoComplete="off" spellCheck={false} disabled={disabled} placeholder="#rrggbb" value={txt ?? value ?? ''} onChange={(e) => { setTxt(e.target.value); const x = read(e.target.value); if (x) onChange(x); }} onBlur={() => { if (txt != null && !txt.trim()) onChange(''); setTxt(null); }} />
    {open && <Float at={box} wide={236} label={label} onClose={() => setOpen(false)}><div className="shade" tabIndex={0} role="slider" aria-label="Intensité et clarté" aria-valuetext={value} style={{ '--h': `hsl(${h} 100% 50%)` }} {...drag((x, y) => set([h, x, 1 - y]))} onKeyDown={arrows((x, y) => set([h, lim(s + x * 0.03), lim(v + y * 0.03)]))}><i style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: toHex(hsv) }} /></div><div className="hue" tabIndex={0} role="slider" aria-label="Teinte" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(h)} {...drag((x) => set([x * 359, s || 0.7, v || 0.6]))} onKeyDown={arrows((x) => set([(h + x * 4 + 360) % 360, s, v]))}><i style={{ left: `${(h / 360) * 100}%` }} /></div></Float>}</span>;
}
