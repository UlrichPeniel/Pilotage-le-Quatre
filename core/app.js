// Cœur métier : droits par rôle, règles, enchaînements et tâches automatiques.
// Tourne sur le serveur (données SQLite) et dans l'aperçu de démonstration (données en mémoire).
import { S, COLLS, isClient, ROLES, STEPS, CONTENT, LEGAL } from './schema.js';
import { checkPost, cleanOptions, mediaOf } from './rules.js';
import { cleanZones, imagePrompt, PRESETS, SIZES, styleText } from './designs.js';
import { byId, sum, addDays, addMonths, days, totals, issued, sign, invoiceState, missionCost, reportData, targetPlan, monthEnd } from './calc.js';

export class AppError extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const no = (m = 'Accès refusé') => { throw new AppError(m, 403); };
const bad = (m) => { throw new AppError(m); };
const FINANCE = ['invoices', 'payments', 'expenses'];
const CRM = ['opportunities', 'quotes', 'contacts'];
const SYSTEM = ['audit', 'files', 'notifications', 'reminders', 'settings'];
const TEAM_WRITE = ['tasks', 'times', 'events', 'checklists', 'documents', 'strategies', 'contents', 'campaigns', 'metrics', 'reports', 'messages', 'highlights', 'designs'];
const CONNECT = ['smtp', 'imap', 'whatsapp', 'anthropic', 'images', 'canva', 'tiktok', 'x', 'google']; // réglages contenant des clés
const HIDDEN = ['pass', 'token', 'refresh', 'key', 'secret', 'appSecret', 'verify'];
const DA = ['tone', 'guidelines', 'audience', 'color1', 'color2', 'color3', 'logoFileId', 'logoLightId', 'fontTitleId', 'fontTextId', 'style', 'avoid', 'refIds'];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null) || (!a && !b) || ((Array.isArray(a) || a == null) && (Array.isArray(b) || b == null) && !(a?.length || b?.length));
const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const dupKey = (r) => [r.brandId, r.date, slug(r.channel), slug(r.theme)].join('|');

export class App {
  // env : now(), id(), persist(changes), et selon les réglages : mail, whatsapp, publish, ai, link(path)
  constructor(data, env) {
    this.db = Object.fromEntries(COLLS.map((c) => [c, data[c] || []])); this.env = env; this.rev = 1; this.log = null;
    if (!this.db.settings.length) this.db.settings.push({ id: 'main' });
  }
  get cfg() { return this.db.settings[0]; }
  get now() { return this.env.now(); }
  get today() { return this.now.slice(0, 10); }

  // ---- transactions -------------------------------------------------------
  tx(fn) {
    if (this.log) return fn();
    this.log = new Map();
    try { const r = fn(); const ch = [...this.log.values()].map(({ c, id }) => ({ c, id, doc: byId(this.db[c], id) || null })); if (ch.length) { this.env.persist?.(ch); this.rev++; } return r; }
    catch (e) { for (const { c, id, prev } of this.log.values()) { const i = this.db[c].findIndex((x) => x.id === id); if (prev) { if (i < 0) this.db[c].push(prev); else this.db[c][i] = prev; } else if (i >= 0) this.db[c].splice(i, 1); } throw e; }
    finally { this.log = null; }
  }
  track(c, id) { if (!this.log) throw new Error('écriture hors transaction'); const k = c + id; if (!this.log.has(k)) this.log.set(k, { c, id, prev: byId(this.db[c], id) }); }
  add(c, d) { const doc = { id: this.env.id(), createdAt: this.now, updatedAt: this.now, ...d }; this.track(c, doc.id); this.db[c].push(doc); return doc; }
  set(c, id, patch) { this.track(c, id); const i = this.db[c].findIndex((x) => x.id === id); if (i < 0) bad('Élément introuvable'); return (this.db[c][i] = { ...this.db[c][i], ...patch, updatedAt: this.now }); }
  del(c, id) { this.track(c, id); this.db[c] = this.db[c].filter((x) => x.id !== id); }
  audit(u, action, c, id, label) { this.add('audit', { at: this.now, userId: u?.id || null, who: u?.name || 'Automatique', action, coll: c, ref: id, label: label || '' }); }
  notify(ids, text, go, scope = {}) { for (const userId of new Set(ids.filter(Boolean))) if (byId(this.db.users, userId)?.active) this.add('notifications', { userId, text, go, read: false, at: this.now, ...scope }); }
  bosses() { return this.db.users.filter((u) => u.role === 'direction').map((u) => u.id); }
  clientUsers(brandId, approver) { return this.db.users.filter((u) => isClient(u) && (!approver || u.role === 'client_approbateur') && u.brandIds?.includes(brandId)).map((u) => u.id); }
  missionTeam(m) { return [m?.managerId, ...(m?.memberIds || [])].filter(Boolean); }

  // ---- visibilité ---------------------------------------------------------
  can(u, perm) { return u.role === 'direction' || (!isClient(u) && !!u.perms?.includes(perm)); }
  sees(u, c, d) {
    if (!d || !u?.active) return false;
    if (u.role === 'direction') return true;
    if (c === 'notifications') return d.userId === u.id;
    if (c === 'audit' || c === 'settings') return false;
    if (isClient(u)) return this.clientSees(u, c, d);
    const db = this.db, crm = this.can(u, 'crm'), fin = this.can(u, 'finance');
    const mis = (id) => { const m = byId(db.missions, id); return !!m && (m.managerId === u.id || m.memberIds?.includes(u.id) || db.tasks.some((t) => t.missionId === id && t.assigneeId === u.id)); };
    const brand = (id) => crm || db.missions.some((m) => m.brandId === id && mis(m.id));
    switch (c) {
      case 'missions': return fin || mis(d.id);
      case 'tasks': return d.assigneeId === u.id || mis(d.missionId);
      case 'times': return d.userId === u.id || byId(db.missions, d.missionId)?.managerId === u.id;
      case 'clients': return crm || fin || db.missions.some((m) => m.clientId === d.id && mis(m.id));
      case 'brands': return fin || brand(d.id);
      case 'users': return !isClient(d) || (d.brandIds || []).some(brand);
      case 'offers': case 'templates': case 'highlights': return true;
      case 'events': return d.missionId ? mis(d.missionId) : d.ownerId === u.id || u.role === 'equipe';
      case 'checklists': return d.missionId ? mis(d.missionId) : true;
      case 'contents': case 'strategies': case 'campaigns': return mis(d.missionId);
      case 'accounts': case 'metrics': return brand(d.brandId);
      case 'designs': return !d.brandId || brand(d.brandId);
      case 'reports': return brand(d.brandId);
      case 'messages': return d.missionId ? mis(d.missionId) : crm;
      case 'documents': if (LEGAL.includes(d.type) && !fin && d.createdBy !== u.id) return false; return d.missionId ? mis(d.missionId) : d.brandId ? brand(d.brandId) : d.clientId ? crm : u.role === 'equipe';
      case 'reminders': return d.kind === 'quote' ? crm : fin;
      case 'files': return this.fileVisible(u, d);
      default: return CRM.includes(c) ? crm : FINANCE.includes(c) ? fin : c === 'objectives' ? u.role === 'equipe' && (fin || !['ca', 'encaissements'].includes(d.source)) : false;
    }
  }
  clientSees(u, c, d) {
    const db = this.db, mine = (id) => !!id && !!u.brandIds?.includes(id); const own = db.brands.filter((b) => mine(b.id)).map((b) => b.clientId);
    const mis = (id) => mine(byId(db.missions, id)?.brandId);
    const commercial = () => own.includes(d.clientId) && !!byId(db.clients, d.clientId)?.showBilling && (!d.brandId || mine(d.brandId));
    switch (c) {
      case 'brands': return mine(d.id);
      case 'clients': return own.includes(d.id);
      case 'missions': return mine(d.brandId);
      case 'users': return d.id === u.id || (!isClient(d) && db.missions.some((m) => mine(m.brandId) && m.managerId === d.id));
      case 'events': return !!d.shared && mis(d.missionId);
      case 'contents': return mine(d.brandId) && !!d.sharedAt;
      case 'strategies': return mis(d.missionId) && !!d.shared;
      case 'campaigns': return mis(d.missionId) && !!d.shared;
      case 'metrics': return mine(d.brandId);
      case 'reports': return mine(d.brandId) && d.status === 'publie';
      case 'documents': return !!d.shared && (d.brandId ? mine(d.brandId) : d.missionId ? mis(d.missionId) : own.includes(d.clientId));
      case 'messages': return !d.internal && (d.brandId ? mine(d.brandId) : own.includes(d.clientId) && (!d.missionId || mis(d.missionId)));
      case 'quotes': return commercial() && ['envoye', 'accepte', 'refuse'].includes(d.status);
      case 'invoices': return issued(d) && commercial() && (!d.missionId || !byId(db.missions, d.missionId)?.brandId || mis(d.missionId));
      case 'payments': return !!d.invoiceId && this.clientSees(u, 'invoices', byId(db.invoices, d.invoiceId) || {});
      case 'files': return this.fileVisible(u, d);
      default: return false;
    }
  }
  fileVisible(u, f) {
    if (f.createdBy === u.id) return true; const has = (c, get) => this.db[c].some((d) => get(d).includes(f.id) && this.sees(u, c, d)); const client = isClient(u);
    return has('documents', (d) => (client ? [d.versions?.at(-1)?.fileId] : (d.versions || []).map((v) => v.fileId))) || has('contents', (d) => [d.visualFileId, ...(d.mediaIds || []), ...(client ? [] : [d.compose?.photoId, ...(d.imageIds || []), ...(d.versions || []).flatMap((v) => [v.visualFileId, ...(v.mediaIds || [])])])]) || has('messages', (d) => d.fileIds || []) || has('brands', (d) => (client ? [d.logoFileId] : [d.logoFileId, d.logoLightId, d.fontTitleId, d.fontTextId, ...(d.refIds || [])]))
      || has('invoices', (d) => [d.fneFileId]) || (!client && (has('expenses', (d) => [d.fileId]) || has('payments', (d) => [d.fileId]) || has('templates', (d) => [d.fileId]) || has('designs', (d) => [d.overlayId])));
  }
  redact(u, c, d) {
    const { hash, invite, ...x } = d; if (u.role === 'direction') { if (c === 'accounts') { x.hasToken = !!x.token; delete x.token; delete x.refresh; } if (c === 'users') x.pending = !!invite; return x; }
    const pick = (...k) => Object.fromEntries(['id', 'createdAt', 'updatedAt', ...k].filter((n) => n in x).map((n) => [n, x[n]]));
    if (c === 'accounts') { delete x.token; delete x.refresh; }
    if (c === 'missions' && !this.can(u, 'finance')) for (const k of ['price', 'budgetExpenses', 'marginThreshold']) delete x[k];
    if (c === 'offers' && !this.can(u, 'crm')) delete x.price;
    if (c === 'clients' && !isClient(u) && !this.can(u, 'crm') && !this.can(u, 'finance')) return pick('name', 'type', 'sector');
    if (!isClient(u)) { if (c === 'users' && d.id !== u.id) return pick('name', 'role', 'pole', 'active', 'weeklyHours'); return x; }
    if (c === 'missions') return pick('name', 'clientId', 'brandId', 'status', 'start', 'end', 'managerId', 'steps', 'validation', 'pole');
    if (c === 'clients') return pick('name', 'showBilling');
    if (c === 'users') return d.id === u.id ? pick('name', 'email', 'role', 'brandIds', 'active') : pick('name', 'role');
    if (c === 'contents') return { ...pick('missionId', 'brandId', 'theme', 'channel', 'format', 'date', 'time', 'caption', 'visualFileId', 'mediaIds', 'status', 'link', 'publishedAt', 'sharedAt', 'simulated'), needsClient: this.needsClient(d), comments: (d.comments || []).filter((k) => !k.internal) };
    if (c === 'documents') return { ...x, versions: (x.versions || []).slice(-1) };
    if (c === 'strategies') { delete x.versions; return x; }
    if (c === 'quotes') { delete x.versions; delete x.opportunityId; return x; }
    if (c === 'payments') return pick('invoiceId', 'date', 'amount', 'method');
    if (c === 'brands') return pick('clientId', 'name', 'color1', 'color2', 'logoFileId');
    if (c === 'messages') return pick('clientId', 'brandId', 'missionId', 'contentId', 'campaignId', 'documentId', 'text', 'fileIds', 'userId', 'author', 'fromClient', 'at', 'via');
    return x;
  }
  publicSettings(u) {
    const s = Object.fromEntries(Object.entries(this.cfg).filter(([k]) => !CONNECT.includes(k))); const pub = { company: s.company || {}, invoice: s.invoice || {}, id: 'main' };
    if (isClient(u)) return pub; if (u.role !== 'direction') return { ...s, opening: this.can(u, 'finance') ? s.opening : undefined, plans: this.can(u, 'finance') ? s.plans : undefined };
    const mask = (o = {}) => ({ ...o, ...Object.fromEntries(HIDDEN.filter((k) => o[k]).map((k) => [k, '••••••'])) });
    return { ...s, ...Object.fromEntries(CONNECT.map((k) => [k, mask(this.cfg[k])])) };
  }
  state(u) {
    const out = {}; for (const c of COLLS) if (c !== 'settings') out[c] = (c === 'audit' ? this.db.audit.slice(-400) : c === 'notifications' ? this.db.notifications.filter((n) => n.userId === u.id).slice(-60) : this.db[c]).filter((d) => this.sees(u, c, d)).map((d) => this.redact(u, c, d));
    return { rev: this.rev, me: this.redact({ role: 'direction' }, 'users', u), today: this.today, now: this.now, settings: this.publicSettings(u), channels: { ...this.env.status?.(), demo: !!this.env.demo }, ...out };
  }

  // ---- écriture générique -------------------------------------------------
  clean(c, patch) {
    const out = {};
    for (const [k, v] of Object.entries(patch || {})) {
      const f = S[c].f[k]; if (!f) continue; const name = `« ${f.l} »`;
      if (v === '' || v == null) { out[k] = f.t === 'refs' || f.t === 'files' || f.t === 'tags' ? [] : null; continue; }
      if (f.t === 'num' || f.t === 'money') { const n = Number(v); if (!Number.isFinite(n)) bad(`${name} doit être un nombre`); if (f.t === 'money' && n < 0) bad(`${name} ne peut pas être négatif`); out[k] = f.t === 'money' ? Math.round(n) : n; }
      else if (f.t === 'date') { if (!/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z')) || new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) !== v) bad(`${name} n’est pas une date valide`); out[k] = v; }
      else if (f.t === 'time') { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) bad(`${name} n’est pas une heure valide`); out[k] = v; }
      else if (f.t === 'bool') out[k] = !!v;
      else if (f.t === 'sel') { const ok = Array.isArray(f.o) ? f.o.includes(v) : Object.hasOwn(f.o, v); if (!ok) bad(`${name} : valeur inconnue`); out[k] = v; }
      else if (['refs', 'files', 'tags'].includes(f.t)) { if (!Array.isArray(v)) bad(`${name} invalide`); out[k] = [...new Set(v.map(String))]; if (f.t === 'tags' && f.o) out[k] = out[k].filter((x) => Object.hasOwn(f.o, x)); }
      else if (f.t === 'json') { if (typeof v !== 'object' || JSON.stringify(v).length > 400000) bad(`${name} invalide`); out[k] = v; }
      else { if (String(v).length > 20000) bad(`${name} est trop long`); out[k] = String(v); }
    }
    if ('lines' in out) out.lines = (Array.isArray(out.lines) ? out.lines : []).map((l) => ({ label: String(l.label || ''), qty: Number(l.qty) || 0, price: Math.round(Number(l.price) || 0), nature: ['media', 'production'].includes(l.nature) ? l.nature : 'honoraires', offerId: l.offerId || null })).filter((l) => l.label || l.price);
    if (out.period && !/^\d{4}-(0[1-9]|1[0-2])$/.test(out.period)) bad('Le mois doit être au format AAAA-MM');
    if (out.options) out.options = cleanOptions(out.options); if (c === 'designs' && 'zones' in out) out.zones = cleanZones(out.zones); if (out.refIds?.length > 8) bad('Huit images de référence au maximum');
    for (const k of ['color1', 'color2', 'color3']) if (out[k] && !/^#[0-9a-f]{6}$/i.test(out[k])) bad('Les couleurs doivent être au format #RRGGBB');
    return out;
  }
  // Tout élément cité doit exister et être visible par la personne qui écrit.
  checkRefs(u, c, d) {
    for (const [k, v] of Object.entries(d)) { const f = S[c].f[k]; if (!f || v == null) continue; const coll = f.t === 'file' || f.t === 'files' ? 'files' : f.r; if (!coll) continue; for (const id of Array.isArray(v) ? v : [v]) if (!this.sees(u, coll, byId(this.db[coll], id))) no(`« ${f.l} » : élément introuvable ou non autorisé`); }
  }
  // Cohérence client > marque > mission, déduite et vérifiée ici et non dans l'écran.
  align(d, c) {
    const f = S[c].f; const m = d.missionId && c !== 'tasks' && c !== 'times' ? byId(this.db.missions, d.missionId) : null;
    if (c === 'contents') { d.brandId = m?.brandId || bad('Cette mission n’a pas de marque : ajoutez-la d’abord à la mission'); d.clientId = m.clientId; if (d.accountId && byId(this.db.accounts, d.accountId)?.brandId !== d.brandId) bad('Ce compte appartient à une autre marque'); }
    else if (m && m.clientId && 'brandId' in f) { if (d.brandId && m.brandId && d.brandId !== m.brandId) bad('La mission et la marque ne correspondent pas'); d.brandId = d.brandId || m.brandId || null; if ('clientId' in f) { if (d.clientId && d.clientId !== m.clientId) bad('La mission appartient à un autre client'); d.clientId = m.clientId; } }
    if (d.brandId && 'clientId' in f && c !== 'brands') { const b = byId(this.db.brands, d.brandId); if (d.clientId && b.clientId !== d.clientId) bad('La marque appartient à un autre client'); d.clientId = b.clientId; }
    return d;
  }
  guard(u, c, op, d) {
    if (SYSTEM.includes(c)) no(); if (u.role === 'direction') return;
    if (isClient(u)) { if (op === 'create' && (c === 'messages' || c === 'documents')) return; no(); }
    if (c === 'times') { if (d.userId !== u.id) no('Vous ne pouvez saisir que vos propres heures'); return; }
    if (c === 'messages' && op !== 'create') no();
    if (TEAM_WRITE.includes(c) || (c === 'brands' && op === 'update' && u.role === 'equipe')) return; if (['clients', 'brands', ...CRM].includes(c) && this.can(u, 'crm')) return; if (FINANCE.includes(c) && this.can(u, 'finance')) return;
    if (c === 'missions' && op === 'update' && d.managerId === u.id) return;
    no();
  }
  create(u, c, input) {
    return this.tx(() => {
      if (!S[c]) bad('Type inconnu'); let d = this.clean(c, input);
      if (c === 'times' && !d.userId) d.userId = u.id;
      this.guard(u, c, 'create', d); for (const [k, f] of Object.entries(S[c].f)) if (f.req && (d[k] == null || d[k] === '')) bad(`« ${f.l} » est obligatoire`);
      this.checkRefs(u, c, d); d = this.align(d, c); d.createdBy = u.id;
      if (isClient(u)) { if (d.brandId ? !u.brandIds.includes(d.brandId) : !this.db.brands.some((b) => u.brandIds.includes(b.id) && b.clientId === d.clientId)) no(); }
      this.hooks[c]?.call(this, u, d, null, input); const doc = this.add(c, d);
      if (!this.sees(u, c, doc)) no('Vous ne pouvez pas créer cet élément hors de votre périmètre');
      this.after(u, c, doc); this.audit(u, 'Création', c, doc.id, doc.name || doc.title || doc.label || doc.theme || doc.number); return this.redact(u, c, doc);
    });
  }
  update(u, c, id, input) {
    return this.tx(() => {
      const old = byId(this.db[c] || [], id); if (!S[c] || !this.sees(u, c, old)) bad('Élément introuvable'); this.guard(u, c, 'update', old);
      let p = this.clean(c, input); if (c === 'brands' && !this.can(u, 'crm')) for (const k of Object.keys(p)) if (!DA.includes(k)) delete p[k]; if (S[c].f.token && !p.token) delete p.token;
      if (c === 'missions' && !this.can(u, 'finance')) for (const k of ['price', 'budgetHours', 'budgetExpenses', 'marginThreshold', 'clientId', 'brandId']) delete p[k];
      const changed = Object.fromEntries(Object.entries(p).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(old[k] ?? null)));
      if (!Object.keys(changed).length) return this.redact(u, c, old);
      for (const [k, f] of Object.entries(S[c].f)) if (f.req && k in p && (p[k] == null || p[k] === '')) bad(`« ${f.l} » est obligatoire`);
      this.checkRefs(u, c, changed);
      if ('missionId' in changed && !('brandId' in changed) && c !== 'contents') { p.brandId = null; if ('clientId' in S[c].f && !('clientId' in changed)) p.clientId = null; }
      const next = this.align({ ...old, ...p }, c); this.guard(u, c, 'update', next); this.hooks[c]?.call(this, u, next, old, input);
      const doc = this.set(c, id, next); if (!this.sees(u, c, doc)) no('Cette modification sort de votre périmètre'); this.after(u, c, doc, old);
      this.audit(u, 'Modification', c, id, `${doc.name || doc.title || doc.label || doc.theme || doc.number || ''} (${Object.keys(changed).map((k) => S[c].f[k].l.toLowerCase()).join(', ')})`); return this.redact(u, c, doc);
    });
  }
  remove(u, c, id) {
    return this.tx(() => {
      const d = byId(this.db[c] || [], id); if (!this.sees(u, c, d)) bad('Élément introuvable'); this.guard(u, c, 'delete', d);
      if (c === 'invoices' && issued(d)) bad('Une facture émise ne se supprime pas : créez un avoir'); if (c === 'quotes' && d.status !== 'brouillon') bad('Un devis envoyé ne se supprime pas');
      if (c === 'users') bad('Désactivez le compte plutôt que de le supprimer : son historique est conservé'); if (c === 'contents' && ['publie', 'en_envoi'].includes(d.status)) bad('Ce contenu est déjà parti');
      if (c === 'missions' && d.internal) bad('La mission de lancement ne se supprime pas');
      for (const [k, s] of Object.entries(S)) for (const [n, f] of Object.entries(s.f)) if (f.r === c && this.db[k].some((x) => (Array.isArray(x[n]) ? x[n].includes(id) : x[n] === id))) bad(`Impossible : utilisé dans « ${s.n} »`);
      this.del(c, id); this.audit(u, 'Suppression', c, id, d.name || d.title || d.label || d.theme); return { ok: true };
    });
  }

  hooks = {
    users(u, d, old) {
      d.email = d.email.trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(d.email)) bad('Adresse e-mail invalide'); if (this.db.users.some((x) => x.email === d.email && x.id !== old?.id)) bad('Cette adresse a déjà un compte');
      if (!old) d.active = true; if (isClient(d)) { d.perms = []; if (!d.brandIds?.length) bad('Choisissez au moins une marque pour un accès client'); if (new Set(d.brandIds.map((b) => byId(this.db.brands, b).clientId)).size > 1) bad('Un accès client ne peut couvrir qu’un seul client'); } else d.brandIds = [];
      if (old?.role === 'direction' && (d.role !== 'direction' || !d.active) && this.db.users.filter((x) => x.role === 'direction' && x.active).length < 2) bad('Il faut garder au moins un compte Direction actif');
    },
    missions(u, d, old) { if (d.start && d.end && d.end < d.start) bad('La fin précède le début'); if (!old) d.steps = d.steps || STEPS.map((name) => ({ name, done: false })); if (!d.internal && !d.clientId) bad('« Client » est obligatoire'); if (d.brandId && byId(this.db.brands, d.brandId).clientId !== d.clientId) bad('La marque appartient à un autre client'); },
    tasks(u, d, old) { d.doneAt = d.status === 'terminee' ? old?.doneAt || this.today : null; },
    times(u, d) { if (!(d.hours > 0 && d.hours <= 24)) bad('Les heures doivent être comprises entre 0 et 24'); if (d.taskId && byId(this.db.tasks, d.taskId).missionId !== d.missionId) bad('Cette tâche appartient à une autre mission'); },
    opportunities(u, d, old) { if (d.stage === 'gagnee' && old?.stage !== 'gagnee' && !this.winning) bad('Utilisez « Convertir en mission » pour gagner une opportunité'); if (d.stage === 'perdue') d.closedAt = this.today; const s = old?.stage; if (s !== d.stage) d.history = [...(old?.history || []), { at: this.now, stage: d.stage, by: u.name }]; },
    quotes(u, d, old) { if (old && old.status !== 'brouillon') bad('Ce devis est envoyé : créez une nouvelle version'); if (!old) Object.assign(d, { status: 'brouillon', version: 1, versions: [], number: this.number('quote', d.date) }); d.taxRate ??= this.cfg.invoice?.taxRate ?? 18; d.validUntil ||= addDays(d.date, this.cfg.invoice?.quoteDays || 30); },
    invoices(u, d, old, input) {
      if (old && issued(old)) { for (const k of Object.keys(S.invoices.f)) if (!['fne', 'fneFileId', 'missionId'].includes(k) && JSON.stringify(d[k] ?? null) !== JSON.stringify(old[k] ?? null)) bad('Une facture émise ne se modifie pas : créez un avoir'); return; }
      if (d.due < d.date) bad('L’échéance précède la date de facture'); if (!old) Object.assign(d, { status: 'brouillon', kind: 'facture', number: null }); d.taxRate ??= this.cfg.invoice?.taxRate ?? 18;
    },
    payments(u, d, old) {
      if (!!d.invoiceId === !!d.expenseId) bad('Un paiement se rattache à une facture ou à une dépense'); if (!d.amount) bad('Le montant doit être supérieur à zéro'); const rest = old?.amount || 0;
      if (d.invoiceId) { const i = byId(this.db.invoices, d.invoiceId); if (!issued(i) || i.kind === 'avoir') bad('Émettez la facture avant d’enregistrer un paiement'); const b = totals(i).ttc - sum(this.db.payments.filter((p) => p.invoiceId === i.id && p.id !== old?.id), (p) => p.amount) - sum(this.db.invoices.filter((x) => x.refInvoiceId === i.id && issued(x)), (x) => totals(x).ttc); if (d.amount > b) bad(`Le montant dépasse le solde dû (${b} FCFA)`); }
      else { const e = byId(this.db.expenses, d.expenseId); if (e.status === 'estimee') bad('Passez la dépense en « Validée » avant de la payer'); const b = e.amount + (e.tax || 0) - sum(this.db.payments.filter((p) => p.expenseId === e.id && p.id !== old?.id), (p) => p.amount); if (d.amount > b) bad(`Le montant dépasse le solde dû (${b} FCFA)`); }
    },
    expenses(u, d, old) { if (d.kind === 'directe' && !d.missionId) bad('Rattachez cette dépense directe à une mission'); if (old && this.db.payments.some((p) => p.expenseId === old.id)) { const paid = sum(this.db.payments.filter((p) => p.expenseId === old.id), (p) => p.amount); if (d.amount + (d.tax || 0) < paid) bad('Le montant ne peut pas être inférieur à ce qui est déjà payé'); } d.recurring ||= 'aucune'; d.nature ||= 'general'; },
    accounts(u, d, old) { if (old && (old.channel !== d.channel || old.brandId !== d.brandId)) { if (d.token === old.token) d.token = null; d.refresh = null; d.expiresAt = null; } },
    designs(u, d, old) { d.size ||= 'portrait'; d.bg ||= 'c1'; if (!old && !d.zones?.length) d.zones = cleanZones(PRESETS.photo.zones); },
    contents(u, d, old) {
      if (d.compose) { const k = d.compose; d.compose = Object.fromEntries(['designId', 'titre', 'texte', 'photoId', 'size', 'scene'].filter((x) => k[x]).map((x) => [x, String(k[x]).slice(0, 3000)])); if (d.compose.photoId && d.compose.photoId !== old?.compose?.photoId && !this.sees(u, 'files', byId(this.db.files, d.compose.photoId))) no(); }
      if (!old) { Object.assign(d, { status: 'brouillon', comments: [], versions: [], attempts: 0 }); return; } if (['publie', 'en_envoi'].includes(old.status)) bad('Ce contenu est déjà publié');
      const keys = ['theme', 'channel', 'format', 'caption', 'brief', 'visualFileId', 'mediaIds', 'options', 'accountId', 'missionId']; const edited = keys.some((k) => !same(d[k], old[k]));
      if (edited) { d.versions = [...(old.versions || []), { at: this.now, by: u.name, caption: old.caption || '', visualFileId: old.visualFileId || null, mediaIds: old.mediaIds || [], theme: old.theme }].slice(-20); if (['approuve', 'programme', 'echec'].includes(old.status)) { d.status = 'en_validation'; d.comments = [...(old.comments || []), { at: this.now, by: u.name, text: 'Contenu modifié après approbation : nouvelle validation demandée.' }]; this.askApproval(d); } }
      if (old.status === 'programme' && (!d.date || !d.time)) bad('Un contenu programmé garde une date et une heure');
    },
    documents(u, d, old, input) {
      if (isClient(u)) { d.shared = true; d.fromClient = true; d.approval = 'aucune'; } d.versions = old?.versions || [];
      if (input?.fileId) { if (!this.sees(u, 'files', byId(this.db.files, input.fileId))) no(); d.versions = [...d.versions, { fileId: input.fileId, at: this.now, by: u.name }]; if (old && old.approval === 'approuve') d.approval = 'demandee'; }
      if (old && d.approval === 'approuve' && old.approval !== 'approuve') bad('L’approbation se donne depuis le document'); if (d.approval === 'demandee') d.shared = true;
    },
    strategies(u, d, old) { if (!old) Object.assign(d, { status: 'brouillon', version: 1, versions: [], shared: false }); else if (['approuve', 'en_validation'].includes(old.status) && JSON.stringify(d.sections) !== JSON.stringify(old.sections)) Object.assign(d, { status: 'brouillon', versions: [...old.versions, { version: old.version, at: this.now, by: u.name, sections: old.sections, status: old.status }], version: old.version + 1, shared: false }); },
    metrics(u, d, old) { if (this.db.metrics.some((m) => m.id !== old?.id && m.brandId === d.brandId && m.channel === d.channel && m.period === d.period)) bad('Ces statistiques existent déjà pour ce mois : modifiez-les'); d.source ||= 'Saisie manuelle'; },
    reports(u, d, old) { if (!old) { if (this.db.reports.some((r) => r.brandId === d.brandId && r.period === d.period)) bad('Le rapport de ce mois existe déjà'); Object.assign(d, { status: 'brouillon', data: this.reportSnap(d.brandId, d.period) }); } else if (old.status === 'publie') bad('Rapport déjà partagé : repassez-le en brouillon pour le modifier'); },
    messages(u, d) { d.userId = u.id; d.author = u.name; d.at = this.now; d.fromClient = isClient(u); d.via = 'plateforme'; if (isClient(u)) d.internal = false; for (const [k, c] of [['contentId', 'contents'], ['campaignId', 'campaigns'], ['documentId', 'documents']]) if (d[k]) { const x = byId(this.db[c], d[k]); const m = byId(this.db.missions, x.missionId); const cid = x.clientId || m?.clientId; if (cid && cid !== d.clientId) bad('Cet élément appartient à un autre client'); d.missionId ||= x.missionId || null; d.brandId ||= x.brandId || m?.brandId || null; } },
  };
  after(u, c, d, old) {
    if (c === 'tasks' && d.assigneeId && d.assigneeId !== old?.assigneeId && d.assigneeId !== u.id) this.notify([d.assigneeId], `Nouvelle tâche : ${d.title}`, 'taches');
    if (c === 'messages') { const m = byId(this.db.missions, d.missionId); const text = `Message de ${d.author}`; if (d.fromClient) this.notify([...(m ? this.missionTeam(m) : []), ...this.bosses()], text, 'messages', { clientId: d.clientId }); else if (!d.internal) this.notify(this.db.users.filter((x) => isClient(x) && this.sees(x, 'messages', d)).map((x) => x.id), text, 'messages', { clientId: d.clientId }); }
    if (c === 'documents' && d.approval === 'demandee' && old?.approval !== 'demandee') this.notify(this.clientUsers(d.brandId, true), `À valider : ${d.name}`, 'livrables', { clientId: d.clientId });
    if (c === 'documents' && d.fromClient && !old) this.notify([...this.missionTeam(byId(this.db.missions, d.missionId)), ...this.bosses()], `Document déposé par le client : ${d.name}`, 'documents');
    if (c === 'times' || (c === 'expenses' && d.missionId)) { const m = byId(this.db.missions, d.missionId); if (m) { const a = missionCost(this.db, this.cfg, m, this.today).alerts; const fresh = a.filter((x) => !(m.alerted || []).includes(x.split(' : ')[0].replace(/[\d.,]+/g, ''))); if (fresh.length) { this.set('missions', m.id, { alerted: a.map((x) => x.split(' : ')[0].replace(/[\d.,]+/g, '')) }); this.notify(this.bosses(), `${m.name} : ${fresh.join(', ')}`, 'rentabilite'); } } }
  }
  number(kind, date) {
    const inv = this.cfg.invoice || {}; const tpl = { quote: inv.quoteFormat || 'DEV-{AAAA}-{000}', invoice: inv.invoiceFormat || 'FAC-{AAAA}-{000}', credit: inv.creditFormat || 'AV-{AAAA}-{000}' }[kind];
    const y = date.slice(0, 4), key = `${kind}-${y}`; const n = (this.cfg.counters?.[key] || 0) + 1; this.set('settings', 'main', { counters: { ...this.cfg.counters, [key]: n } });
    return tpl.replace('{AAAA}', y).replace('{MM}', date.slice(5, 7)).replace(/\{(0+)\}/, (_, z) => String(n).padStart(z.length, '0'));
  }
  needsClient(c) { return byId(this.db.missions, c.missionId)?.validation === 'client'; }
  askApproval(c) { const m = byId(this.db.missions, c.missionId); if (this.needsClient(c)) { c.sharedAt = this.now; this.notify(this.clientUsers(c.brandId, true), `Contenu à valider : ${c.theme}`, 'validations', { clientId: c.clientId }); } else this.notify([m.managerId, ...this.bosses()], `Contenu à valider : ${c.theme}`, 'contenus'); }
  reportSnap(brandId, p) { return reportData({ ...this.db, campaigns: this.db.campaigns.filter((c) => c.shared).map((c) => ({ ...c, brandId: byId(this.db.missions, c.missionId)?.brandId })) }, brandId, p); }

  // ---- actions ------------------------------------------------------------
  act(u, name, p = {}) {
    if (!u?.active) no(); const fn = Object.hasOwn(ACTIONS, name) && ACTIONS[name]; if (!fn) bad('Action inconnue');
    return fn.async ? fn.fn.call(this, u, p) : this.tx(() => fn.call(this, u, p));
  }
  get(u, c, id) { const d = byId(this.db[c], id); if (!this.sees(u, c, d)) bad('Élément introuvable'); return d; }
  team(u) { if (isClient(u)) no(); }
  need(u, perm) { if (!this.can(u, perm)) no(); }

  startMission(u, base, offerIds, start) {
    const offers = offerIds.map((i) => byId(this.db.offers, i)).filter(Boolean); const m = this.add('missions', { status: 'en_cours', start, offerIds, pole: offers[0]?.pole || null, validation: 'client', reportRule: 'validation', marginThreshold: this.cfg.marginThreshold ?? 20, memberIds: [], budgetExpenses: 0, budgetHours: sum(offers, (o) => sum(o.tasks || [], (t) => t.hours)), steps: STEPS.map((name, i) => ({ name, done: false, ownerId: base.managerId || null, due: addDays(start, [2, 7, 21, 28, 45, 60][i]) })), createdBy: u.id, ...base });
    for (const o of offers) {
      for (const t of o.tasks || []) this.add('tasks', { title: t.title, missionId: m.id, priority: t.priority || 'normale', due: addDays(start, Number(t.offset) || 0), assigneeId: m.managerId || null, status: 'a_faire', hours: Number(t.hours) || 0, createdBy: u.id });
      if (o.checklist?.length) this.add('checklists', { name: `Contrôle : ${o.name}`, missionId: m.id, family: o.family, items: o.checklist.map((label) => ({ label, done: false })) });
    }
    this.add('events', { title: 'Point de lancement', type: 'reunion', date: addDays(start, 3), time: '10:00', missionId: m.id, ownerId: m.managerId || null, shared: true });
    if (m.managerId) this.notify([m.managerId], `Mission ouverte : ${m.name}`, `mission-${m.id}`); return m;
  }
  reminderText(kind, d, c) {
    const r = this.cfg.reminders || {}; const st = kind === 'invoice' ? invoiceState(this.db, d, this.today) : null; const fill = (t) => String(t).replaceAll('{client}', c.name).replaceAll('{numero}', d.number).replaceAll('{objet}', d.title || '').replaceAll('{solde}', money(st ? st.balance : totals(d).ttc)).replaceAll('{echeance}', frDate(kind === 'invoice' ? d.due : d.validUntil)).replaceAll('{agence}', this.cfg.company?.name || 'Le Quatre');
    return kind === 'invoice' ? { subject: fill(r.invoiceSubject || 'Facture {numero} : solde à régler'), body: fill(r.invoiceBody || 'Bonjour,\n\nSauf erreur de notre part, la facture {numero}, échue le {echeance}, présente un solde de {solde}.\n\nMerci de nous indiquer la date de règlement prévue. Si le paiement est déjà parti, ne tenez pas compte de ce message.\n\n{agence}') }
      : { subject: fill(r.quoteSubject || 'Devis {numero} : votre avis'), body: fill(r.quoteBody || 'Bonjour,\n\nNous vous avons transmis le devis {numero} pour « {objet} ». Il est valable jusqu’au {echeance}.\n\nSouhaitez-vous que nous en parlions ?\n\n{agence}') };
  }
  // L'envoi est enregistré « en cours » avant l'appel externe : un arrêt du serveur ne provoque jamais de doublon.
  async sendReminder(u, kind, d, channel, auto) {
    const c = byId(this.db.clients, d.clientId); const { subject, body } = this.reminderText(kind, d, c); const to = channel === 'email' ? c.email : c.whatsapp;
    const log = this.tx(() => this.add('reminders', { kind, ref: d.id, number: d.number, clientId: c.id, channel, to: to || '', subject, body, status: 'en_cours', auto, at: this.now, by: u?.name || 'Automatique' }));
    let status = 'envoye', error = null, extId = null;
    try { if (!to) throw new Error(channel === 'email' ? 'Adresse e-mail du client manquante' : 'Numéro WhatsApp du client manquant'); if (channel === 'whatsapp' && !c.whatsappConsent) throw new Error('Accord du client pour WhatsApp non enregistré'); const send = this.env[channel === 'email' ? 'mail' : 'whatsapp']; if (!send) throw new Error('Canal non configuré dans Paramètres'); extId = (await send.call(this.env, { to, subject, body, kind, vars: [c.name, d.number, money(kind === 'invoice' ? invoiceState(this.db, d, this.today).balance : totals(d).ttc), frDate(kind === 'invoice' ? d.due : d.validUntil)] }))?.id || null; if (this.env.demo) status = 'simule'; }
    catch (e) { status = 'echec'; error = e.message; }
    this.tx(() => { this.set('reminders', log.id, { status, error, extId }); this.audit(u, status === 'echec' ? 'Relance en échec' : 'Relance envoyée', 'reminders', log.id, `${d.number} par ${channel}`); if (status === 'echec') this.notify(this.bosses(), `Relance en échec pour ${d.number} : ${error}`, 'relances'); });
    return byId(this.db.reminders, log.id);
  }
  reminderDue(kind, d) {
    const r = this.cfg.reminders || {}, c = byId(this.db.clients, d.clientId); if (!r.auto || !c || c.remindersPaused || d.remindersPaused || c.reminderChannel === 'aucun') return [];
    const nums = (x) => String(x || '').split(/[ ,;]+/).map(Number).filter((n) => n >= 0 && Number.isFinite(n)).sort((a, b) => a - b); let steps, age;
    if (kind === 'invoice') { const s = invoiceState(this.db, d, this.today); if (s.state !== 'en_retard') return []; steps = nums(c.reminderDelays || r.invoiceDelays || '3,10,20'); age = s.late; }
    else { if (d.status !== 'envoye' || d.validUntil < this.today) return []; steps = nums(r.quoteDelays || '5,12'); age = days(d.sentAt.slice(0, 10), this.today); }
    steps = steps.slice(0, Number(r.max) || 3); const chans = c.reminderChannel === 'les_deux' ? ['email', 'whatsapp'] : [c.reminderChannel || 'email'];
    return chans.filter((ch) => { const past = this.db.reminders.filter((x) => x.ref === d.id && x.channel === ch); if (past.some((x) => x.at.slice(0, 10) === this.today)) return false; const done = past.filter((x) => x.status !== 'echec').length; return done < steps.length && age >= steps[done]; });
  }
  async publish(id) {
    const c = byId(this.db.contents, id), a = byId(this.db.accounts, c.accountId);
    this.tx(() => this.set('contents', id, { status: 'en_envoi', attempts: (c.attempts || 0) + 1, attemptAt: this.now, error: null }));
    try { if (!this.env.publish) throw new Error('Publication automatique non configurée'); const files = mediaOf(c).map((i) => byId(this.db.files, i)), wrong = checkPost(c, files); if (wrong.length) throw new Error(wrong.join('. ')); const r = await this.env.publish({ content: c, account: a, files }); this.tx(() => { this.set('contents', id, { status: 'publie', link: r.link || null, extId: r.id || null, publishedAt: this.now, simulated: !!r.simulated, sharedAt: c.sharedAt || this.now }); this.audit(null, r.simulated ? 'Publication simulée' : 'Publication', 'contents', id, c.theme); }); }
    catch (e) { this.tx(() => { this.set('contents', id, { status: 'echec', error: e.message, maybeSent: !!e.uncertain }); this.audit(null, 'Publication en échec', 'contents', id, c.theme); this.notify([byId(this.db.missions, c.missionId)?.managerId, ...this.bosses()], `Publication en échec : ${c.theme}`, 'contenus'); }); }
  }
  // Passage régulier : publications à l'heure, relances, charges récurrentes, rappels et rapports.
  async tick() {
    if (this.ticking) return; this.ticking = true;
    try {
      const stamp = this.now.slice(0, 16);
      for (const c of this.db.contents.filter((x) => x.status === 'en_envoi' && Date.parse(this.now) - Date.parse(x.attemptAt) > 15 * 6e4)) this.tx(() => { this.set('contents', c.id, { status: 'echec', maybeSent: true, error: 'Envoi interrompu. Vérifiez sur le réseau si le post est parti avant de relancer.' }); this.notify(this.bosses(), `Publication à vérifier : ${c.theme}`, 'contenus'); });
      for (const r of this.db.reminders.filter((x) => x.status === 'en_cours' && Date.parse(this.now) - Date.parse(x.at) > 15 * 6e4)) this.tx(() => this.set('reminders', r.id, { status: 'incertain', error: 'Envoi interrompu : vérifiez avant de relancer' }));
      for (const { id } of this.db.contents.filter((x) => x.status === 'programme' && `${x.date}T${x.time}` <= stamp)) { const c = byId(this.db.contents, id); if (c?.status !== 'programme') continue; const a = byId(this.db.accounts, c.accountId); if (a?.mode === 'api') await this.publish(c.id); else if (!c.prompted) this.tx(() => { this.set('contents', c.id, { prompted: true }); this.notify([c.assigneeId, byId(this.db.missions, c.missionId)?.managerId], `À publier maintenant sur ${c.channel} : ${c.theme}`, 'contenus'); }); }
      for (const [kind, list] of [['invoice', this.db.invoices.filter((i) => issued(i) && i.kind !== 'avoir')], ['quote', this.db.quotes]]) for (const { id } of list) for (const ch of ['email', 'whatsapp']) { const d = byId(this.db[kind === 'quote' ? 'quotes' : 'invoices'], id); if (d && this.reminderDue(kind, d).includes(ch)) await this.sendReminder(null, kind, d, ch, true); }
      this.tx(() => {
        for (const e of [...this.db.expenses].filter((x) => x.recurring && x.recurring !== 'aucune')) { const step = { mensuel: 1, trimestriel: 3, annuel: 12 }[e.recurring]; for (let n = 1; ; n++) { const date = addMonths(e.date, step * n); if (date > this.today || n > 60) break; if (n <= (e.generated || 0)) continue; const { id, createdAt, updatedAt, generated, fileId, ...rest } = e; this.add('expenses', { ...rest, date, due: e.due ? addMonths(e.due, step * n) : null, recurring: 'aucune', fromId: e.id, status: 'a_valider' }); this.set('expenses', e.id, { generated: n }); } }
        for (const t of this.db.tasks.filter((x) => x.status !== 'terminee' && x.due && x.due <= addDays(this.today, 1) && x.remindedFor !== x.due && x.assigneeId)) { this.set('tasks', t.id, { remindedFor: t.due }); this.notify([t.assigneeId], `Échéance ${t.due < this.today ? 'dépassée' : t.due === this.today ? 'aujourd’hui' : 'demain'} : ${t.title}`, 'taches'); }
        for (const d of this.db.documents.filter((x) => x.expires && x.expires <= addDays(this.today, 30) && x.remindedFor !== x.expires)) { this.set('documents', d.id, { remindedFor: d.expires }); this.notify(this.bosses(), `Échéance proche : ${d.name}`, 'documents'); }
        const last = addMonths(this.today.slice(0, 7) + '-01', -1).slice(0, 7);
        for (const m of this.db.missions.filter((x) => x.brandId && x.status === 'en_cours' && x.reportRule)) if (this.db.metrics.some((k) => k.brandId === m.brandId && k.period === last) && !this.db.reports.some((r) => r.brandId === m.brandId && r.period === last)) { const auto = m.reportRule === 'auto'; const r = this.add('reports', { brandId: m.brandId, missionId: m.id, period: last, comment: '', nextActions: '', status: auto ? 'publie' : 'brouillon', publishedAt: auto ? this.now : null, data: this.reportSnap(m.brandId, last) }); this.notify(auto ? this.clientUsers(m.brandId) : [m.managerId], auto ? 'Votre rapport mensuel est disponible' : 'Rapport mensuel à relire', auto ? 'livrables' : 'rapports', { clientId: m.clientId }); }
      });
    } finally { this.ticking = false; }
  }
}
export const money = (n) => `${Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
export const frDate = (d) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
const later = (fn) => ({ async: true, fn });

const ACTIONS = {
  readNotifications(u) { for (const n of this.db.notifications.filter((x) => x.userId === u.id && !x.read)) this.set('notifications', n.id, { read: true }); },
  winOpportunity(u, { id, quoteId, name, start, managerId, brandName }) {
    this.need(u, 'crm'); const o = this.get(u, 'opportunities', id); if (o.stage === 'gagnee') bad('Cette opportunité est déjà convertie'); const q = quoteId ? this.get(u, 'quotes', quoteId) : this.db.quotes.find((x) => x.opportunityId === id && x.status === 'accepte');
    if (q && (q.status !== 'accepte' || q.clientId !== o.clientId)) bad('Choisissez un devis accepté de ce client'); if (managerId) this.get(u, 'users', managerId); let brandId = o.brandId || q?.brandId;
    if (!brandId) { const mine = this.db.brands.filter((b) => b.clientId === o.clientId); brandId = (mine.length === 1 && !brandName ? mine[0] : this.add('brands', { clientId: o.clientId, name: brandName || byId(this.db.clients, o.clientId).name })).id; }
    const t = q && totals(q); const offers = [...new Set([...(o.offerIds || []), ...(q?.lines || []).map((l) => l.offerId)].filter(Boolean))]; this.set('clients', o.clientId, { type: 'client' });
    const m = this.startMission(u, { name: name || o.title, clientId: o.clientId, brandId, managerId: managerId || o.ownerId || u.id, opportunityId: id, quoteId: q?.id || null, price: t ? t.ht : o.amount || 0, budgetExpenses: t ? t.nature.media + t.nature.production : 0, brief: { objectifs: o.notes || '', budget: money(t ? t.ht : o.amount), contexte: `Origine : ${o.source || 'non précisée'}` } }, offers, start || this.today);
    this.set('opportunities', id, { stage: 'gagnee', closedAt: this.today, missionId: m.id, brandId, history: [...(o.history || []), { at: this.now, stage: 'gagnee', by: u.name }] }); if (q) this.set('quotes', q.id, { missionId: m.id }); this.audit(u, 'Opportunité convertie en mission', 'missions', m.id, m.name); return m;
  },
  createMission(u, p) { if (u.role !== 'direction') no(); const d = this.align(this.clean('missions', p), 'missions'); this.checkRefs(u, 'missions', d); if (!d.name || !d.clientId) bad('Nom et client sont obligatoires'); for (const k of Object.keys(d)) if (d[k] == null) delete d[k]; const m = this.startMission(u, d, d.offerIds || [], d.start || this.today); this.audit(u, 'Création', 'missions', m.id, m.name); return m; },
  quoteSend(u, { id }) { this.need(u, 'crm'); const q = this.get(u, 'quotes', id); if (q.status !== 'brouillon') bad('Ce devis est déjà envoyé'); if (!q.lines?.length) bad('Ajoutez au moins une ligne'); this.set('quotes', id, { status: 'envoye', sentAt: this.now }); if (q.opportunityId) { const o = byId(this.db.opportunities, q.opportunityId); if (['contact', 'qualification'].includes(o.stage)) this.set('opportunities', o.id, { stage: 'proposition', history: [...(o.history || []), { at: this.now, stage: 'proposition', by: u.name }] }); } this.audit(u, 'Devis envoyé', 'quotes', id, q.number); },
  quoteVersion(u, { id }) { this.need(u, 'crm'); const q = this.get(u, 'quotes', id); if (q.status === 'brouillon') bad('Ce devis est déjà modifiable'); if (this.db.invoices.some((i) => i.quoteId === id) || q.missionId) bad('Ce devis a déjà donné lieu à une facture ou à une mission'); this.set('quotes', id, { status: 'brouillon', version: q.version + 1, sentAt: null, decidedAt: null, versions: [...q.versions, { version: q.version, lines: q.lines, taxRate: q.taxRate, date: q.date, title: q.title, terms: q.terms, status: q.status, at: this.now, by: u.name }] }); this.audit(u, `Devis version ${q.version + 1}`, 'quotes', id, q.number); },
  quoteDecision(u, { id, ok }) { this.need(u, 'crm'); const q = this.get(u, 'quotes', id); if (q.status !== 'envoye') bad('Ce devis n’attend pas de décision'); this.set('quotes', id, { status: ok ? 'accepte' : 'refuse', decidedAt: this.now }); this.audit(u, ok ? 'Devis accepté' : 'Devis refusé', 'quotes', id, q.number); },
  quoteInvoice(u, { id, percent = 100 }) {
    this.need(u, 'finance'); const q = byId(this.db.quotes, id); if (!q || q.status !== 'accepte') bad('Le devis doit être accepté'); const pc = Number(percent); if (!(pc > 0 && pc <= 100)) bad('Pourcentage invalide'); const used = sum(this.db.invoices.filter((i) => i.quoteId === id && !this.db.invoices.some((a) => a.refInvoiceId === i.id && issued(a))), (i) => i.quotePercent); if (used + pc > 100.001) bad(`Déjà facturé à ${used} %`);
    const i = this.add('invoices', { clientId: q.clientId, brandId: q.brandId || null, missionId: q.missionId || null, quoteId: id, quotePercent: pc, title: pc < 100 ? `${q.title} (${pc} %)` : q.title, date: this.today, due: addDays(this.today, this.cfg.invoice?.dueDays ?? 30), taxRate: q.taxRate, kind: 'facture', status: 'brouillon', number: null, lines: q.lines.map((l) => (pc < 100 ? { ...l, qty: 1, label: `${l.label} (${pc} %)`, price: Math.round((l.qty * l.price * pc) / 100) } : l)), terms: this.cfg.invoice?.terms || '', createdBy: u.id }); this.audit(u, 'Facture créée depuis le devis', 'invoices', i.id, q.number); return i;
  },
  invoiceIssue(u, { id }) { this.need(u, 'finance'); const i = this.get(u, 'invoices', id); if (issued(i)) bad('Facture déjà émise'); if (!i.lines?.length || !totals(i).ttc) bad('Ajoutez au moins une ligne avec un montant'); if (i.kind === 'avoir') { const s = invoiceState(this.db, byId(this.db.invoices, i.refInvoiceId), this.today); if (totals(i).ttc > s.ttc - s.credited) bad('L’avoir dépasse le montant de la facture'); if (totals(i).ttc > s.balance) bad('L’avoir dépasse le solde restant dû : enregistrez d’abord le remboursement hors de cette facture'); } const number = this.number(i.kind === 'avoir' ? 'credit' : 'invoice', i.date); this.set('invoices', id, { status: 'emise', number, issuedAt: this.now }); this.audit(u, i.kind === 'avoir' ? 'Avoir émis' : 'Facture émise', 'invoices', id, number); return byId(this.db.invoices, id); },
  creditNote(u, { id }) { this.need(u, 'finance'); const i = this.get(u, 'invoices', id); if (!issued(i) || i.kind === 'avoir') bad('Un avoir porte sur une facture émise'); if (!invoiceState(this.db, i, this.today).balance) bad('Cette facture n’a plus de solde à annuler'); const { id: _, number, issuedAt, createdAt, updatedAt, quotePercent, fne, fneFileId, ...r } = i; return this.add('invoices', { ...r, kind: 'avoir', refInvoiceId: id, status: 'brouillon', number: null, date: this.today, due: this.today, title: `Avoir sur ${i.number}` }); },
  sendDocument: later(async function (u, { kind, id, message, pdf }) {
    this.need(u, kind === 'quote' ? 'crm' : 'finance'); const d = this.get(u, kind === 'quote' ? 'quotes' : 'invoices', id), c = byId(this.db.clients, d.clientId); if (!d.number || (kind === 'invoice' && !issued(d))) bad('Émettez d’abord ce document'); if (!c.email) bad('L’adresse e-mail du client est vide'); if (!this.env.mail) bad('Configurez la boîte e-mail dans Paramètres');
    if (kind === 'quote' && d.status === 'brouillon') this.tx(() => ACTIONS.quoteSend.call(this, u, { id })); await this.env.mail({ to: c.email, subject: `${kind === 'quote' ? 'Devis' : 'Facture'} ${d.number}`, body: message, attachments: pdf ? [{ filename: `${d.number}.pdf`, content: pdf }] : [] });
    return this.tx(() => { this.set(kind === 'quote' ? 'quotes' : 'invoices', id, { mailedAt: this.now }); this.audit(u, 'Envoi par e-mail', kind === 'quote' ? 'quotes' : 'invoices', id, d.number); });
  }),
  remind: later(async function (u, { kind, id, channel }) { this.need(u, kind === 'quote' ? 'crm' : 'finance'); if (!['email', 'whatsapp'].includes(channel)) bad('Canal inconnu'); const d = this.get(u, kind === 'quote' ? 'quotes' : 'invoices', id); if (kind === 'quote' ? d.status !== 'envoye' : !(invoiceState(this.db, d, this.today).balance > 0 && issued(d))) bad('Rien à relancer : décision prise ou facture réglée'); if (this.db.reminders.some((r) => r.ref === id && r.channel === channel && (r.status === 'en_cours' || (r.status !== 'echec' && Date.parse(this.now) - Date.parse(r.at) < 36e5)))) bad('Une relance vient déjà de partir sur ce canal'); const r = await this.sendReminder(u, kind, d, channel, false); if (r.status === 'echec') bad(r.error); return r; }),
  pauseReminders(u, { kind, id, on }) { this.need(u, kind === 'quote' ? 'crm' : 'finance'); const c = kind === 'quote' ? 'quotes' : 'invoices'; this.get(u, c, id); this.set(c, id, { remindersPaused: !!on }); this.audit(u, on ? 'Relances suspendues' : 'Relances reprises', c, id); },
  contentMove(u, { id, to, comment, link }) {
    const c = this.get(u, 'contents', id), client = isClient(u), m = byId(this.db.missions, c.missionId); const note = (text) => [...(c.comments || []), { at: this.now, by: u.name, text }]; const from = (...s) => s.includes(c.status) || bad(`Impossible depuis le statut « ${CONTENT[c.status]} »`); let p = {};
    const decide = () => { if (this.needsClient(c) ? u.role !== 'client_approbateur' : client || !(u.role === 'direction' || m.managerId === u.id)) no('La validation revient à la personne désignée'); };
    if (to === 'commentaire') { if (!comment) bad('Écrivez un commentaire'); this.set('contents', id, { comments: note(comment) }); this.notify(client ? this.missionTeam(m) : c.sharedAt ? this.clientUsers(c.brandId) : this.missionTeam(m).filter((x) => x !== u.id), `Commentaire sur ${c.theme}`, client ? 'contenus' : 'validations', { clientId: c.clientId }); return; }
    if (to === 'en_validation') { this.team(u); from('brouillon', 'a_corriger'); if (!c.caption && !c.visualFileId) bad('Ajoutez une légende ou un visuel avant de soumettre'); p = { status: to, sharedAt: c.sharedAt || null }; const d = { ...c, ...p }; this.askApproval(d); p.sharedAt = d.sharedAt; }
    else if (to === 'approuve') { from('en_validation'); decide(); p = { status: to, approvedBy: u.name, approvedAt: this.now, comments: note(comment || 'Approuvé') }; }
    else if (to === 'a_corriger') { from('en_validation'); decide(); if (!comment) bad('Précisez la correction attendue'); p = { status: to, comments: note(comment) }; }
    else if (to === 'programme') { this.team(u); from('approuve', 'echec'); if (!c.date || !c.time) bad('Choisissez une date et une heure'); if (`${c.date}T${c.time}` < this.now.slice(0, 16)) bad('La date de publication est passée'); const a = byId(this.db.accounts, c.accountId); if (!a || a.brandId !== c.brandId || a.channel !== c.channel) bad(`Choisissez le compte ${c.channel} de cette marque`); if (a.mode === 'api' && a.formats?.length && !a.formats.includes(c.format)) bad(`Le format « ${c.format} » n’est pas validé pour ce compte`); if (a.mode === 'api') { const wrong = checkPost(c, mediaOf(c).map((i) => byId(this.db.files, i))); if (wrong.length) bad(wrong.join('. ')); } p = { status: to, prompted: false, error: null, maybeSent: false }; }
    else if (to === 'annuler') { this.team(u); from('programme', 'echec'); p = { status: 'approuve', error: null }; }
    else if (to === 'publie') { this.team(u); from('approuve', 'programme', 'echec'); if (!/^https?:\/\/\S+$/.test(link || '')) bad('Collez le lien du post publié : il sert de preuve'); p = { status: to, link, publishedAt: this.now, manual: true, error: null, sharedAt: c.sharedAt || this.now }; }
    else bad('Changement inconnu');
    this.set('contents', id, p); if (client) this.notify([c.assigneeId, m.managerId], `${to === 'approuve' ? 'Approuvé' : 'À corriger'} par le client : ${c.theme}`, 'contenus'); this.audit(u, `Contenu : ${CONTENT[p.status]}`, 'contents', id, c.theme);
  },
  retryPublish: later(async function (u, { id, force }) { this.team(u); const c = this.get(u, 'contents', id); if (c.status !== 'echec') bad('Ce contenu n’est pas en échec'); if (c.maybeSent && !force) bad('Vérifiez d’abord sur le réseau que le post n’est pas déjà en ligne'); if (byId(this.db.accounts, c.accountId)?.mode !== 'api') bad('Ce compte est en publication manuelle'); await this.publish(id); return this.redact(u, 'contents', byId(this.db.contents, id)); }),
  importContents(u, { missionId, rows, replace }) {
    this.team(u); const m = this.get(u, 'missions', missionId); if (!m.brandId) bad('Cette mission n’a pas de marque'); if (!Array.isArray(rows) || rows.length > 1000) bad('Import limité à 1 000 lignes'); const res = { created: 0, updated: 0, duplicates: [], errors: [] }; const seen = new Set();
    rows.forEach((r, i) => { let d; try { d = this.clean('contents', { theme: r.theme, channel: r.channel, format: r.format || 'Image', date: r.date, time: r.time || '09:00', caption: r.caption, brief: r.brief }); if (!d.theme || !d.channel || !d.date) bad('Date, canal et thème sont obligatoires'); } catch (e) { res.errors.push({ line: r.line || i + 2, why: e.message }); return; }
      const key = dupKey({ ...d, brandId: m.brandId }); if (seen.has(key)) { res.errors.push({ line: r.line || i + 2, why: 'Ligne répétée dans le fichier' }); return; } seen.add(key); const old = this.db.contents.find((c) => c.brandId === m.brandId && (c.importKey === key || dupKey(c) === key));
      if (old) { if (replace && ['brouillon', 'a_corriger'].includes(old.status)) { this.set('contents', old.id, { ...Object.fromEntries(Object.entries(d).filter(([, v]) => v != null)), importKey: key, versions: [...(old.versions || []), { at: this.now, by: u.name, caption: old.caption || '', visualFileId: old.visualFileId || null, theme: old.theme }] }); res.updated++; } else res.duplicates.push({ line: r.line || i + 2, theme: d.theme, status: old.status }); return; }
      this.add('contents', { ...d, missionId, brandId: m.brandId, clientId: m.clientId, status: 'brouillon', comments: [], versions: [], attempts: 0, importKey: key, assigneeId: u.id, accountId: this.db.accounts.find((a) => a.brandId === m.brandId && a.channel === d.channel)?.id || null }); res.created++; });
    this.audit(u, `Import éditorial : ${res.created} créés, ${res.updated} mis à jour`, 'missions', m.id, m.name); return res;
  },
  importMetrics(u, { brandId, rows }) { this.team(u); this.get(u, 'brands', brandId); let n = 0; const errors = []; (rows || []).slice(0, 1000).forEach((r, i) => { try { const d = this.clean('metrics', { ...r, brandId, source: r.source || 'Import de fichier' }); if (!d.channel || !d.period) bad('Mois et canal obligatoires'); const old = this.db.metrics.find((m) => m.brandId === brandId && m.channel === d.channel && m.period === d.period); if (old) this.set('metrics', old.id, d); else this.add('metrics', d); n++; } catch (e) { errors.push({ line: i + 2, why: e.message }); } }); return { created: n, errors }; },
  highlightsToContents(u, { missionId, ids, channel }) { this.team(u); const m = this.get(u, 'missions', missionId); if (!m.brandId) bad('Cette mission n’a pas de marque'); let n = 0; for (const id of ids || []) { const h = this.get(u, 'highlights', id); const d = { theme: h.title, date: h.date, channel, format: 'Image', time: '09:00', brandId: m.brandId }; const key = dupKey(d); if (this.db.contents.some((c) => c.brandId === m.brandId && (c.importKey === key || dupKey(c) === key))) continue; this.add('contents', { ...this.clean('contents', d), missionId, brandId: m.brandId, clientId: m.clientId, status: 'brouillon', comments: [], versions: [], importKey: key, assigneeId: u.id, accountId: this.db.accounts.find((a) => a.brandId === m.brandId && a.channel === channel)?.id || null }); n++; } return { created: n }; },
  generate: later(async function (u, { ids, what = 'legende' }) {
    this.team(u); if (!this.env.ai) bad('L’IA n’est pas configurée : ajoutez la clé dans Paramètres'); const list = (ids || []).slice(0, 20).map((i) => this.get(u, 'contents', i)); const out = [];
    for (const c of list) { if (['publie', 'en_envoi', 'programme', 'approuve'].includes(c.status)) { out.push({ id: c.id, error: 'Contenu déjà approuvé' }); continue; } const b = byId(this.db.brands, c.brandId); const m = byId(this.db.missions, c.missionId);
      const prompt = `Tu écris pour une agence de communication d’Abidjan. Marque : ${b.name}.\n${styleText(b)}\nBrief de la mission : ${JSON.stringify(m.brief || {})}.\nPost à écrire : ${c.theme}. Consignes : ${c.brief || 'aucune'}. Canal : ${c.channel}, format : ${c.format}, date : ${c.date || 'libre'}.\nN’invente ni prix, ni chiffre, ni offre, ni témoignage. ${what === 'idees' ? 'Propose 3 angles différents.' : 'Écris une légende prête à publier adaptée au canal et deux variantes courtes.'}\nRéponds uniquement avec un objet JSON : {"caption": "légende", "variants": ["...", "..."], "headline": "texte du visuel, 7 mots maximum"}`;
      try { const r = parseJson(await this.env.ai(prompt)); if (typeof r.caption !== 'string') throw new Error('Réponse illisible'); this.tx(() => { const now = byId(this.db.contents, c.id); this.set('contents', c.id, { caption: what === 'idees' || now.caption ? now.caption || '' : r.caption.slice(0, 5000), suggestions: [r.caption, ...(Array.isArray(r.variants) ? r.variants : [])].map(String).slice(0, 5), headline: String(r.headline || c.theme).slice(0, 90) }); }); out.push({ id: c.id, ok: true }); } catch (e) { out.push({ id: c.id, error: e.message }); } }
    return out;
  }),
  // Images dans le style de la marque. Elles restent des propositions : rien n'est publié sans validation.
  generateImage: later(async function (u, { id, scene, count = 2, size = 'portrait', designId }) {
    this.team(u); if (!this.env.image) bad('Les images IA ne sont pas configurées : ajoutez la clé Google dans Paramètres'); const c = this.get(u, 'contents', id); if (['publie', 'en_envoi'].includes(c.status)) bad('Ce contenu est déjà publié'); if (!SIZES[size]) bad('Format inconnu'); const b = byId(this.db.brands, c.brandId);
    const n = Math.min(4, Math.max(1, Math.round(Number(count)) || 1)), refs = (b.refIds || []).map((i) => byId(this.db.files, i)).filter((f) => /^image\/(jpeg|png|webp)$/.test(f?.mime)); const text = String(scene || '').trim().slice(0, 3000) || [c.theme, c.brief].filter(Boolean).join('. ');
    const made = await this.env.image({ prompt: imagePrompt({ brand: b, content: c, scene: text, refs: refs.length, size, design: byId(this.db.designs, designId) || PRESETS[designId] }), refs, ratio: SIZES[size].r, count: n, brand: b }); if (!made.length) bad('Aucune image reçue, réessayez');
    return this.tx(() => { const files = made.map((f) => this.add('files', { ...f, ai: true, createdBy: u.id })); const now = byId(this.db.contents, id); if (!now) bad('Ce contenu a été supprimé'); this.set('contents', id, { imageIds: [...(now.imageIds || []), ...files.map((f) => f.id)].slice(-16) }); this.audit(u, `${files.length} image(s) IA générée(s)`, 'contents', id, c.theme); return files.map((f) => f.id); });
  }),
  canvaTemplates: later(async function (u) { this.team(u); if (!this.env.canva) bad('Canva n’est pas relié : connectez-le dans Paramètres'); return this.env.canva.templates(); }),
  canvaFields: later(async function (u, { templateId }) { this.team(u); if (!this.env.canva) bad('Canva n’est pas relié'); return this.env.canva.fields(String(templateId)); }),
  canvaFill: later(async function (u, { id, templateId, values, size = 'portrait' }) {
    this.team(u); if (!this.env.canva) bad('Canva n’est pas relié'); const c = this.get(u, 'contents', id); if (['publie', 'en_envoi'].includes(c.status)) bad('Ce contenu est déjà publié'); if (!SIZES[size]) bad('Format inconnu'); const v = {};
    for (const [k, x] of Object.entries(values || {}).slice(0, 60)) if (x?.type === 'image') { if (x.fileId) v[k] = { type: 'image', file: this.get(u, 'files', x.fileId) }; } else if (x?.text) v[k] = { type: 'text', text: String(x.text).slice(0, 3000) };
    if (!Object.keys(v).length) bad('Remplissez au moins un champ'); const f = await this.env.canva.fill({ templateId: String(templateId), values: v, size: SIZES[size], brand: byId(this.db.brands, c.brandId) }); return this.tx(() => { const d = this.add('files', { ...f, createdBy: u.id }); this.audit(u, 'Visuel créé dans Canva', 'contents', id, c.theme); return d; });
  }),
  // Réglages que TikTok autorise pour ce compte (exigés à l'écran avant chaque publication).
  creatorInfo: later(async function (u, { accountId }) { this.team(u); const a = this.get(u, 'accounts', accountId); if (a.channel !== 'TikTok' || !this.env.creator) bad('Compte TikTok introuvable'); return this.env.creator(byId(this.db.accounts, a.id)); }),
  disconnect(u, { what, accountId }) { if (u.role !== 'direction') no(); if (what === 'canva') { const { token, refresh, expiresAt, connectedAt, ...k } = this.cfg.canva || {}; this.set('settings', 'main', { canva: k }); this.env.settingsChanged?.(); } else { this.get(u, 'accounts', accountId); this.set('accounts', accountId, { token: null, refresh: null, expiresAt: null }); } this.audit(u, 'Connexion retirée', 'settings', 'main', what || ''); },
  draftStrategy: later(async function (u, { id }) { this.team(u); if (!this.env.ai) bad('L’IA n’est pas configurée : ajoutez la clé dans Paramètres'); const s = this.get(u, 'strategies', id), m = byId(this.db.missions, s.missionId), b = byId(this.db.brands, m.brandId); if (s.status !== 'brouillon') bad('Seul un brouillon peut être complété'); const r = parseJson(await this.env.ai(`Tu es stratège en communication digitale à Abidjan. Marque : ${b?.name || m.name}. Ton : ${b?.tone || ''}. Audience : ${b?.audience || ''}. Brief : ${JSON.stringify(m.brief || {})}.\nComplète uniquement les rubriques vides de cette stratégie : ${JSON.stringify(s.sections)}.\nÉcris court et concret. Ne donne aucun chiffre absent du brief : écris « à confirmer ».\nRéponds uniquement avec un objet JSON {"sections":[{"title":"...","body":"..."}]} avec les mêmes titres.`)); return this.tx(() => this.set('strategies', id, { sections: s.sections.map((x) => (x.body ? x : { ...x, body: String((r.sections || []).find((y) => y.title === x.title)?.body || '') })) })); }),
  useTemplate(u, { id, missionId }) { this.team(u); const t = this.get(u, 'templates', id), m = this.get(u, 'missions', missionId), b = byId(this.db.brands, m.brandId), c = byId(this.db.clients, m.clientId); const fill = (s) => String(s || '').replaceAll('{client}', c?.name || '').replaceAll('{marque}', b?.name || '').replaceAll('{mission}', m.name).replaceAll('{ton}', b?.tone || '').replaceAll('{audience}', m.brief?.audiences || b?.audience || '').replaceAll('{objectifs}', m.brief?.objectifs || '').replaceAll('{budget}', m.brief?.budget || ''); const sections = (t.sections || []).map((s) => ({ title: s.title, body: fill(s.body) })); if (t.type === 'strategie') return this.add('strategies', { missionId, title: `Stratégie digitale : ${b?.name || m.name}`, sections, status: 'brouillon', version: 1, versions: [], shared: false, createdBy: u.id }); return this.add('documents', { name: `${t.name} : ${b?.name || m.name}`, type: t.type === 'brief' ? 'Brief' : 'Autre', missionId, clientId: m.clientId, brandId: m.brandId, text: sections.map((s) => `${s.title}\n${s.body}`).join('\n\n'), versions: t.fileId ? [{ fileId: t.fileId, at: this.now, by: u.name }] : [], shared: false, approval: 'aucune', createdBy: u.id }); },
  strategyMove(u, { id, to, comment }) { const s = this.get(u, 'strategies', id), m = byId(this.db.missions, s.missionId); if (to === 'en_validation') { this.team(u); if (s.status === 'approuve') bad('Déjà approuvée'); this.set('strategies', id, { status: to, shared: true }); this.notify(this.clientUsers(m.brandId, true), `Stratégie à valider : ${s.title}`, 'livrables', { clientId: m.clientId }); } else { if (u.role !== 'client_approbateur') no('La validation revient au client approbateur'); if (s.status !== 'en_validation') bad('Cette stratégie n’attend pas de validation'); if (to === 'a_corriger' && !comment) bad('Précisez la correction attendue'); if (!['approuve', 'a_corriger'].includes(to)) bad('Changement inconnu'); this.set('strategies', id, { status: to, comments: [...(s.comments || []), { at: this.now, by: u.name, text: comment || 'Approuvée' }] }); this.notify(this.missionTeam(m), `${to === 'approuve' ? 'Stratégie approuvée' : 'Stratégie à corriger'} : ${s.title}`, `mission-${m.id}`); } this.audit(u, `Stratégie : ${to}`, 'strategies', id, s.title); },
  documentDecision(u, { id, ok, comment }) { const d = this.get(u, 'documents', id); if (u.role !== 'client_approbateur') no('La validation revient au client approbateur'); if (d.approval !== 'demandee') bad('Ce document n’attend pas de validation'); if (!ok && !comment) bad('Précisez la correction attendue'); this.set('documents', id, { approval: ok ? 'approuve' : 'a_corriger', decisions: [...(d.decisions || []), { at: this.now, by: u.name, ok: !!ok, text: comment || '' }] }); this.notify([d.createdBy, ...this.missionTeam(byId(this.db.missions, d.missionId))], `${ok ? 'Approuvé' : 'À corriger'} par le client : ${d.name}`, 'documents'); this.audit(u, ok ? 'Livrable approuvé' : 'Correction demandée', 'documents', id, d.name); },
  reportMove(u, { id, to }) { this.team(u); const r = this.get(u, 'reports', id); const m = byId(this.db.missions, r.missionId); if (!(u.role === 'direction' || m?.managerId === u.id)) no('Le responsable de mission partage le rapport'); if (to === 'actualiser') { if (r.status === 'publie') bad('Rapport déjà partagé'); this.set('reports', id, { data: this.reportSnap(r.brandId, r.period) }); return; } if (!['publie', 'brouillon'].includes(to)) bad('Changement inconnu'); this.set('reports', id, { status: to, publishedAt: to === 'publie' ? this.now : null }); if (to === 'publie') this.notify(this.clientUsers(r.brandId), 'Votre rapport mensuel est disponible', 'livrables'); this.audit(u, to === 'publie' ? 'Rapport partagé' : 'Rapport repris', 'reports', id, r.period); },
  shareContent(u, { id, on }) { this.team(u); const c = this.get(u, 'contents', id); if (!on && c.status === 'en_validation' && this.needsClient(c)) bad('Ce contenu attend la validation du client'); this.set('contents', id, { sharedAt: on ? this.now : null }); },
  invite(u, { id }) { if (u.role !== 'direction') no(); const x = this.get(u, 'users', id); const { token, hash } = this.env.token(); this.set('users', id, { invite: { hash, until: addDays(this.today, 7) } }); this.audit(u, 'Invitation', 'users', id, x.name); return { path: `/#invitation-${token}`, email: x.email }; },
  saveSettings(u, { patch }) {
    if (u.role !== 'direction') no(); const out = {}; const allowed = ['company', 'invoice', 'reminders', 'hourly', 'plans', 'opening', 'profitTaxRate', 'marginThreshold', ...CONNECT]; for (const [k, v] of Object.entries(patch || {})) { if (!allowed.includes(k)) continue; if (v && typeof v === 'object' && !Array.isArray(v)) { const o = { ...this.cfg[k] }; for (const [n, x] of Object.entries(v)) if (x !== '••••••' && !(CONNECT.includes(k) && ['refresh', 'expiresAt', 'connectedAt'].includes(n)) && !(k === 'canva' && n === 'token')) o[n] = x; out[k] = o; } else out[k] = v; }
    for (const f of ['quoteFormat', 'invoiceFormat', 'creditFormat']) if (out.invoice?.[f] && !/\{0+\}/.test(out.invoice[f])) bad('Chaque format de numéro doit contenir un compteur, par exemple {000}'); if (out.invoice && [out.invoice.invoiceFormat, out.invoice.creditFormat].some((x) => x && !x.includes('{AAAA}'))) bad('Les numéros de facture doivent contenir {AAAA} : le compteur repart chaque année'); this.set('settings', 'main', out); this.audit(u, 'Paramètres modifiés', 'settings', 'main', Object.keys(out).join(', ')); this.env.settingsChanged?.();
  },
};
export function parseJson(t) { const s = String(t), a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b < a) throw new Error('Réponse illisible, réessayez'); return JSON.parse(s.slice(a, b + 1)); }
