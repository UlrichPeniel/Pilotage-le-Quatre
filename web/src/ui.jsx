import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { BadgeCheck, Bell, CalendarDays, ChartColumn, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Clock3, Download, Ellipsis, FileChartColumn, FileText, FolderOpen, Handshake, House, Image as ImageIcon, Images, LayoutDashboard, LogOut, Megaphone, MessagesSquare, Minus, Moon, Paperclip, Pencil, Plus, ReceiptText, Rocket, Search as SearchIcon, Send, Settings, SlidersHorizontal, Sparkles, Sun, Target, Users, Wallet, X } from 'lucide-react';
import { S, optionLabel } from '../../core/schema.js';
import { byId } from '../../core/calc.js';
import { writeXlsx } from '../../core/sheet.js';
import { api } from './api.js';
import { DatePick, NumberPick, Select, TimePick } from './controls.jsx';

export const Ctx = createContext(null); export const useApp = () => useContext(Ctx);
export const nf = (n, d = 0) => (n == null || n === '' ? '' : (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('fr-FR', { maximumFractionDigits: d }).replace(/\u202f/g, '\u00a0'));
export const cfa = (n) => (n == null ? '–' : `${nf(n)}\u00a0F`);
export const short = (n) => { const a = Math.abs(n || 0); return a >= 1e6 ? `${nf(n / 1e6, a >= 1e7 ? 1 : 2)}\u00a0M` : a >= 1e3 ? `${nf(n / 1e3)}\u00a0k` : nf(n); };
export const pc = (x) => (x == null ? '–' : `${nf(x * 100)}\u00a0%`);
export const dt = (d, o = { day: 'numeric', month: 'short' }) => (d ? new Date(d.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC', ...o }) : '–');
export const when = (d) => (d ? `${dt(d)} à ${d.slice(11, 16)}` : '');
export const mon = (m, o = { month: 'long', year: 'numeric' }) => dt(m + '-01', o);

const P = { home: LayoutDashboard, brief: ClipboardList, deal: Handshake, coins: Wallet, team: Users, users: Users, folder: FolderOpen, chat: MessagesSquare, rocket: Rocket, gear: Settings, house: House, approve: BadgeCheck, posts: Images, chart: ChartColumn, report: FileChartColumn, bill: ReceiptText, check: Check, cal: CalendarDays, pen: Pencil, mega: Megaphone, doc: FileText, target: Target, bell: Bell, plus: Plus, x: X, search: SearchIcon, left: ChevronLeft, right: ChevronRight, down: Download, sun: Sun, moon: Moon, tag: ImageIcon, send: Send, out: LogOut, spark: Sparkles, clip: Paperclip, more: Ellipsis, filter: SlidersHorizontal, chevron: ChevronDown, clock: Clock3, minus: Minus };
export const Icon = ({ n, s = 20 }) => { const I = P[n]; return <I size={s} strokeWidth={1.8} aria-hidden="true" />; };
export const Btn = ({ kind = '', icon, children, ...p }) => <button type="button" className={`btn ${kind}`} {...p}>{icon && <Icon n={icon} s={17} />}{children}</button>;
export const Card = ({ title, action, children, className = '', dark }) => <section className={`card ${dark ? 'dark' : ''} ${className}`}>{(title || action) && <header><h2>{title}</h2>{action}</header>}{children}</section>;
export const Tag = ({ tone = '', children }) => <span className={`tag ${tone}`}><i />{children}</span>;
export const Empty = ({ children, action }) => <div className="empty"><p>{children}</p>{action}</div>;
export const Bar = ({ v, max = 1, tone = '', mark, label }) => <div className={`bar ${tone}`} role="img" aria-label={label}><i style={{ width: `${Math.max(0, Math.min(100, (v / (max || 1)) * 100))}%` }} />{mark != null && <b style={{ left: `${Math.min(100, (mark / (max || 1)) * 100)}%` }} />}</div>;
export const Tabs = ({ list, value, onChange }) => <div className="tabs" role="tablist">{Object.entries(list).map(([k, l]) => <button type="button" role="tab" aria-selected={value === k} key={k} onClick={() => onChange(k)}>{l}</button>)}</div>;
export const pairs = (o) => (Array.isArray(o) ? o.map((x) => (typeof x === 'string' ? [x, x] : [x.id, x.name || x.title])) : Object.entries(o));
export const Sel = ({ options, all, label, className, ...p }) => <Select mini label={label || all} placeholder={all || label} empty={all} options={pairs(options)} className={className} {...p} />;
export const Person = ({ id }) => { const { db } = useApp(); const u = byId(db.users, id); return u ? <span className="person"><b>{u.name.slice(0, 1)}</b>{u.name}</span> : <span className="mute">Non attribué</span>; };

export function Sheet({ title, sub, onClose, children, wide, foot }) {
  const ref = useRef(); const id = useId();
  useEffect(() => { const prev = document.activeElement; const el = ref.current; (el.querySelector('[data-first],input:not([type=hidden]),[role=combobox],textarea') || el).focus?.(); const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } if (e.key === 'Tab') { const f = [...el.querySelectorAll('button:not([tabindex="-1"]),input,textarea,a[href]')].filter((x) => !x.disabled && x.offsetParent); if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); } } }; el.addEventListener('keydown', k); return () => { el.removeEventListener('keydown', k); prev?.focus?.(); }; }, []);
  return <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && onClose()}><div className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} ref={ref} tabIndex={-1}><header><div><h2 id={id}>{title}</h2>{sub && <p className="mute">{sub}</p>}</div><button type="button" className="round" aria-label="Fermer" onClick={onClose}><Icon n="x" /></button></header><div className="scrolly">{children}</div>{foot && <footer>{foot}</footer>}</div></div>;
}

export function FileInput({ value, onChange, multiple, accept }) {
  const { db, toast } = useApp(); const [busy, setBusy] = useState(false); const [names, setNames] = useState({}); const list = multiple ? value || [] : value ? [value] : [];
  const add = async (fs) => { setBusy(true); try { const got = []; for (const f of fs) { const d = await api.upload(f); setNames((n) => ({ ...n, [d.id]: d.name })); got.push(d.id); } onChange(multiple ? [...list, ...got] : got[0]); } catch (e) { toast(e.message, true); } setBusy(false); };
  return <div className="files">{list.map((i) => <span className="chip" key={i}>{names[i] || byId(db.files, i)?.name || 'Fichier'}<button type="button" aria-label="Retirer" onClick={() => onChange(multiple ? list.filter((x) => x !== i) : null)}><Icon n="x" s={14} /></button></span>)}<label className="btn ghost">{busy ? 'Envoi…' : <><Icon n="clip" s={17} />{list.length && !multiple ? 'Remplacer' : 'Joindre'}</>}<input type="file" hidden multiple={multiple} accept={accept} onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) add(f); }} /></label></div>;
}
export function Field({ f, value, onChange, scope = {}, filter }) {
  const { db } = useApp(); const id = useId(); const opts = () => { let l = db[f.r] || []; if (filter) l = l.filter(filter); else if (f.r === 'brands' && scope.clientId) l = l.filter((x) => x.clientId === scope.clientId); else if (f.r === 'missions' && scope.brandId) l = l.filter((x) => x.brandId === scope.brandId); else if (f.r === 'missions' && scope.clientId) l = l.filter((x) => x.clientId === scope.clientId); else if (f.r === 'users') l = l.filter((x) => x.active && !x.role.startsWith('client_')); return l; }; const name = (x) => x.name || x.title || x.label || x.theme || x.number || x.handle; const set = (e) => onChange(e.target.value); let el;
  if (f.t === 'bool') return <label className="check"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />{f.l}</label>;
  if (f.t === 'area') el = <textarea id={id} rows={4} value={value || ''} onChange={set} />;
  else if (f.t === 'sel') el = <Select id={id} value={value} onChange={onChange} options={pairs(f.o)} empty={f.req ? undefined : 'Aucun'} placeholder="Choisir" />;
  else if (f.t === 'ref') el = <Select id={id} value={value} onChange={onChange} options={opts().map((o) => [o.id, name(o)])} empty={f.req ? undefined : 'Aucun'} placeholder="Choisir" />;
  else if (f.t === 'refs' || f.t === 'tags') { const l = f.t === 'tags' ? Object.entries(f.o) : opts().map((o) => [o.id, name(o)]); const v = value || []; el = <div className="chips" id={id}>{l.length ? l.map(([k, n]) => <button type="button" key={k} className="chip" aria-pressed={v.includes(k)} onClick={() => onChange(v.includes(k) ? v.filter((x) => x !== k) : [...v, k])}>{n}</button>) : <span className="mute">Aucun choix disponible</span>}</div>; }
  else if (f.t === 'file' || f.t === 'files') el = <FileInput value={value} onChange={onChange} multiple={f.t === 'files'} />;
  else if (f.t === 'date') el = <DatePick id={id} value={value} onChange={onChange} />;
  else if (f.t === 'time') el = <TimePick id={id} value={value} onChange={onChange} />;
  else if (f.t === 'num') el = <NumberPick id={id} value={value} onChange={onChange} />;
  else el = <input id={id} type={f.t === 'money' ? 'number' : f.secret ? 'password' : 'text'} min={f.t === 'money' ? 0 : undefined} autoComplete="off" value={value ?? ''} onChange={set} placeholder={f.secret ? 'Laisser vide pour conserver' : undefined} />;
  return <div className={`field ${['area', 'refs', 'tags', 'files', 'file'].includes(f.t) ? 'full' : ''}`}><label htmlFor={id}>{f.l}{f.req ? ' *' : ''}{f.t === 'money' ? ' (FCFA)' : ''}</label>{el}</div>;
}
// Formulaire construit depuis le schéma. fields limite et ordonne les champs.
export function Editor({ coll, doc = {}, fields, title, onClose, onDone, extra, filters = {}, submit, wide, deletable = true }) {
  const { run, ask } = useApp(); const [v, setV] = useState(() => ({ ...doc })); const [busy, setBusy] = useState(false); const keys = fields || Object.keys(S[coll].f).filter((k) => S[coll].f[k].t !== 'json');
  const set = (k, x) => setV((o) => { const n = { ...o, [k]: x }; if (k === 'clientId' && 'brandId' in S[coll].f && o.brandId) n.brandId = ''; if (k === 'missionId' && !keys.includes('brandId')) delete n.brandId; return n; });
  const save = async (e) => { e?.preventDefault(); setBusy(true); const data = Object.fromEntries([...keys, ...Object.keys(v).filter((k) => !doc.id && k in S[coll].f), ...(extra?.keys || [])].map((k) => [k, v[k]])); const r = submit ? await submit(data) : await run(doc.id ? 'update' : 'create', coll, doc.id, data); setBusy(false); if (r !== undefined) { onDone?.(r); onClose(); } };
  return <Sheet title={title || `${doc.id ? 'Modifier' : 'Ajouter'} : ${S[coll].n.toLowerCase()}`} onClose={onClose} wide={wide} foot={<>{doc.id && deletable && <Btn kind="ghost" onClick={async () => { if (await ask('Supprimer définitivement cet élément ?', 'Supprimer') && (await run('remove', coll, doc.id)) !== undefined) onClose(); }}>Supprimer</Btn>}<span className="grow" /><Btn kind="ghost" onClick={onClose}>Annuler</Btn><button className="btn main" form="editor" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></>}>
    <form id="editor" className="form" onSubmit={save} noValidate>{keys.map((k) => <Field key={k} f={S[coll].f[k]} value={v[k]} onChange={(x) => set(k, x)} scope={v} filter={filters[k]} />)}{extra?.render?.(v, set)}</form></Sheet>;
}
export function Table({ cols, rows, onRow, empty = 'Rien à afficher pour l’instant.', name, limit = 60 }) {
  const { toast } = useApp(); const [sort, setSort] = useState(null); const [n, setN] = useState(limit); const raw = (c, r) => (c.v ? c.v(r) : r[c.k]); const list = useMemo(() => { if (!sort) return rows; const c = cols[sort.i]; return [...rows].sort((a, b) => { const x = raw(c, a), y = raw(c, b); return (x == null ? 1 : y == null ? -1 : typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'fr')) * sort.d; }); }, [rows, sort, cols]);
  if (!rows.length) return <Empty>{empty}</Empty>;
  return <><div className="tablewrap"><table><thead><tr>{cols.map((c, i) => <th key={i} className={c.num ? 'num' : ''} aria-sort={sort?.i === i ? (sort.d > 0 ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => setSort((s) => ({ i, d: s?.i === i ? -s.d : 1 }))}>{c.l}{sort?.i === i ? (sort.d > 0 ? ' ↑' : ' ↓') : ''}</button></th>)}</tr></thead><tbody>{list.slice(0, n).map((r) => <tr key={r.id || JSON.stringify(r)} className={onRow ? 'click' : ''} tabIndex={onRow ? 0 : undefined} onClick={onRow && ((e) => !e.target.closest('button,a,input') && onRow(r))} onKeyDown={onRow && ((e) => e.key === 'Enter' && e.target === e.currentTarget && onRow(r))}>{cols.map((c, i) => <td key={i} data-l={c.l} className={c.num ? 'num' : ''}>{c.r ? c.r(r) : raw(c, r) ?? '–'}</td>)}</tr>)}</tbody></table></div>
    <div className="under">{list.length > n && <Btn kind="ghost" onClick={() => setN(n + 100)}>Afficher la suite ({list.length - n})</Btn>}<span className="grow" />{name && <Btn kind="ghost" icon="down" onClick={() => saveXlsx(name, [{ name, rows: [cols.filter((c) => c.l).map((c) => c.l), ...list.map((r) => cols.filter((c) => c.l).map((c) => raw(c, r) ?? ''))] }]).catch((e) => toast(e.message, true))}>Excel</Btn>}</div></>;
}
export const fileName = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').toLowerCase();
export const saveXlsx = (name, sheets) => api.save(`${fileName(name)}.xlsx`, writeXlsx(sheets));
export const opt = (coll, k, v) => optionLabel(S[coll].f[k].o, v);
export const Thumb = ({ id, alt = '' }) => { const u = id && api.url(id); return u ? <img className="thumb" src={u} alt={alt} /> : null; };
export const FileLink = ({ id, name }) => { const { db } = useApp(); const f = byId(db.files, id); return f ? <button type="button" className="link" onClick={() => api.open(id)}>{name || f.name}</button> : null; };
// Fil de discussion ou de commentaires
export function Talk({ items, onSend, files, placeholder = 'Écrire un message' }) { const { me } = useApp(); const [t, setT] = useState(''); const [f, setF] = useState([]); const [busy, setB] = useState(false); const end = useRef(); useEffect(() => { const p = end.current?.parentElement; if (p) p.scrollTop = p.scrollHeight; }, [items.length]); const go = async () => { if (!t.trim() || busy) return; setB(true); if ((await onSend(t.trim(), f)) !== undefined) { setT(''); setF([]); } setB(false); };
  return <div className="talk"><div className="bubbles">{items.map((m, i) => <div key={m.id || i} className={`bubble ${(m.userId ? m.userId === me.id : m.by === me.name) ? 'mine' : ''}`}><small>{m.author || m.by} · {when(m.at)}{m.via && m.via !== 'plateforme' ? ` · par ${m.via}` : ''}{m.internal ? ' · note interne' : ''}</small><p>{m.text}</p>{m.fileIds?.map((x) => <FileLink key={x} id={x} />)}</div>)}{!items.length && <p className="mute">Aucun échange pour l’instant.</p>}<span ref={end} /></div>{onSend && <div className="compose"><textarea rows={2} aria-label={placeholder} placeholder={placeholder} value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) go(); }} />{files && <FileInput multiple value={f} onChange={setF} />}<Btn kind="main" icon="send" disabled={!t.trim() || busy} onClick={go}>Envoyer</Btn></div>}</div>; }
