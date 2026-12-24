import { createServer } from 'node:http';
import { randomBytes, createHash, createHmac, scrypt, timingSafeEqual, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync, strToU8 } from 'fflate';
import { App, AppError } from '../core/app.js';
import { base, demo } from '../core/seed.js';
import { COLLS } from '../core/schema.js';
import { Store } from './store.js';
import { connectors } from './connectors.js';
import { oauth } from './oauth.js';

const sc = promisify(scrypt), sha = (s) => createHash('sha256').update(s).digest('hex'), DIST = join(fileURLToPath(new URL('..', import.meta.url)), 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const INLINE = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'video/mp4', 'video/quicktime', 'video/webm'];
export const hashPassword = async (p) => { if (String(p || '').length < 10) throw new AppError('Le mot de passe doit contenir au moins 10 caractères'); const s = randomBytes(16); return `${s.toString('hex')}:${(await sc(String(p), s, 64)).toString('hex')}`; };
const cleanName = (n) => String(n || 'fichier').replace(/[\u0000-\u001f"\\/]/g, '_').slice(0, 160), cleanMime = (m) => { const x = String(m || '').split(';')[0]; return /^[\w.+-]+\/[\w.+-]+$/.test(x) ? x : 'application/octet-stream'; };
export const CSP = "default-src 'self'; img-src 'self' data: blob: https://*.blob.vercel-storage.com; media-src 'self' blob: https://*.blob.vercel-storage.com; style-src 'self' 'unsafe-inline'; font-src 'self' data: blob:; connect-src 'self' https://vercel.com https://*.vercel-storage.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
const checkPassword = async (p, h) => { const [s, k] = (h || DUMMY).split(':'); return timingSafeEqual(await sc(String(p), Buffer.from(s, 'hex'), 64), Buffer.from(k, 'hex')) && !!h; };

const today = () => new Date().toISOString().slice(0, 10), newId = () => randomUUID().replaceAll('-', '');
async function seed(seedDemo) { const s = seedDemo ? demo(today(), newId) : base(today(), newId); if (seedDemo) { const hash = await hashPassword('demonstration'); for (const u of s.users) u.hash = hash; s.settings[0].reminders.auto = false; } return Object.entries(s).flatMap(([c, l]) => l.map((doc) => ({ c, id: doc.id, doc }))); }

// Assemble le cœur métier, les services externes et les routes, quel que soit le stockage.
export function assemble({ store, data, baseUrl, seedDemo, setupCode, behindProxy }) {
  const env = { now: () => new Date().toISOString(), id: newId, persist: (c) => store.save(c), token: () => { const token = randomBytes(32).toString('hex'); return { token, hash: sha(token) }; } };
  const mac = (x) => createHmac('sha256', store.key).update(x).digest('hex');
  // Adresse temporaire que les réseaux sociaux peuvent lire : une heure, un seul fichier.
  env.ownFile = async (f) => { const until = Date.now() + 36e5; return `${baseUrl}/p/${f.id}-${until}-${mac(`${f.id}-${until}`)}.${f.mime.startsWith('video/') ? 'mp4' : f.mime === 'image/webp' ? 'webp' : 'jpg'}`; };
  env.publicFile = async (f) => (store.sign ? store.sign(f.id, 'get', 36e5) : env.ownFile(f));
  const app = new App(data, env); const auth = oauth({ app: () => app, mac, baseUrl }); const con = connectors(env, () => app, store, auth); con.refresh();
  const setup = () => (app.db.users.length ? null : setupCode);
  const session = async (res, u) => { const t = randomBytes(32).toString('hex'); await store.addSession(sha(t), u.id, Date.now() + 14 * 864e5); res.setHeader('set-cookie', `lq=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600${baseUrl.startsWith('https') ? '; Secure' : ''}`); };
  const cookie = (req) => (req.headers.cookie || '').match(/(?:^|; )lq=([0-9a-f]{64})/)?.[1]; const who = async (req) => { const t = cookie(req); const id = t && await store.sessionUser(sha(t)); const u = id && app.db.users.find((x) => x.id === id); return u?.active ? u : null; };
  const body = (req, max) => store.outside(async () => { const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) throw new AppError('Fichier trop volumineux', 413); parts.push(c); } return Buffer.concat(parts); });
  // La réponse part après l'enregistrement : on n'annonce jamais une écriture qui a échoué.
  const send = (res, code, d) => { const t = Buffer.from(JSON.stringify(d)); return () => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); for (let i = 0; i < t.length; i += 1e6) res.write(t.subarray(i, i + 1e6)); res.end(); }; };

  async function api(req, res, url) {
    const p = url.pathname, ip = behindProxy ? (req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() : req.socket.remoteAddress;
    if (req.method === 'POST' && req.headers['x-le-quatre'] !== '1') throw new AppError('Requête refusée', 403);
    if (p === '/api/hello') return send(res, 200, { setup: !!setup(), demo: seedDemo, direct: !!store.sign });
    if (p === '/api/setup' && req.method === 'POST') { const b = JSON.parse(await body(req, 1e4)); if (!setup()) throw new AppError('Installation déjà faite', 403); if (await store.limited('s' + ip)) throw new AppError('Trop d’essais, attendez 15 minutes', 429); if (b.code !== setup()) { await store.fail('s' + ip); throw new AppError('Code d’installation incorrect', 403); } if (!b.name || !/^\S+@\S+\.\S+$/.test(b.email || '')) throw new AppError('Nom et e-mail sont obligatoires'); const hash = await hashPassword(b.password); if (!setup()) throw new AppError('Installation déjà faite', 403); const u = app.tx(() => { const u = app.add('users', { name: b.name, email: b.email.trim().toLowerCase(), role: 'direction', active: true, brandIds: [], perms: [], weeklyHours: 40, hash }); for (const m of app.db.missions.filter((x) => x.internal)) app.set('missions', m.id, { managerId: u.id }); for (const t of app.db.tasks) app.set('tasks', t.id, { assigneeId: u.id }); return u; }); await session(res, u); return send(res, 200, { ok: true }); }
    if (p === '/api/login' && req.method === 'POST') { const b = JSON.parse(await body(req, 1e4)); const mail = String(b.email || '').trim().toLowerCase(); if (await store.limited(ip + mail) || await store.limited('i' + mail)) throw new AppError('Trop d’essais, attendez 15 minutes', 429); const u = app.db.users.find((x) => x.email === mail && x.active); if (!(await checkPassword(b.password, u?.hash))) { await store.fail(ip + mail); if (u) await store.fail('i' + mail); throw new AppError('E-mail ou mot de passe incorrect', 401); } await store.clearFails(ip + mail); app.tx(() => app.audit(u, 'Connexion', 'users', u.id, u.name)); await session(res, u); return send(res, 200, { ok: true }); }
    if (p === '/api/accept' && req.method === 'POST') { const b = JSON.parse(await body(req, 1e4)); const h = sha(String(b.token || '')); const find = () => app.db.users.find((x) => x.active && x.invite?.hash === h && x.invite.until >= app.today); if (!find()) throw new AppError('Ce lien n’est plus valable : demandez-en un nouveau', 403); const hash = await hashPassword(b.password); const u = find(); if (!u) throw new AppError('Ce lien n’est plus valable', 403); app.tx(() => { app.set('users', u.id, { hash, invite: null }); app.audit(u, 'Accès activé', 'users', u.id, u.name); }); await store.dropUserSessions(u.id); await session(res, u); return send(res, 200, { ok: true }); }
    const u = await who(req); if (!u) throw new AppError('Connectez-vous', 401);
    if (p === '/api/oauth/depart') { const to = auth.start(u, url.searchParams.get('p'), url.searchParams.get('a') || ''); return () => { res.writeHead(302, { location: to, 'cache-control': 'no-store' }); res.end(); }; }
    if (p === '/api/logout' && req.method === 'POST') { await store.dropSession(sha(cookie(req))); res.setHeader('set-cookie', 'lq=; Path=/; Max-Age=0'); return send(res, 200, { ok: true }); }
    if (p === '/api/password' && req.method === 'POST') { const b = JSON.parse(await body(req, 1e4)); if (await store.limited('p' + u.id)) throw new AppError('Trop d’essais, attendez 15 minutes', 429); if (!(await checkPassword(b.old, u.hash))) { await store.fail('p' + u.id); throw new AppError('Mot de passe actuel incorrect', 403); } const hash = await hashPassword(b.password); app.tx(() => app.set('users', u.id, { hash })); await store.dropUserSessions(u.id, sha(cookie(req))); return send(res, 200, { ok: true }); }
    if (p === '/api/state') { const v = `${store.version(app)}-${app.today}`; if (url.searchParams.get('v') === v) return send(res, 200, { same: true }); return send(res, 200, { ...app.state(u), v }); }
    if (p === '/api/do' && req.method === 'POST') { const b = JSON.parse(await body(req, 12e6)); const r = b.op === 'create' ? app.create(u, b.coll, b.data) : b.op === 'update' ? app.update(u, b.coll, b.id, b.data) : b.op === 'remove' ? app.remove(u, b.coll, b.id) : await app.act(u, b.op, b.data); if (b.op === 'update' && b.coll === 'users' && b.data?.active === false) await store.dropUserSessions(b.id); return send(res, 200, { result: r ?? null, state: { ...app.state(app.db.users.find((x) => x.id === u.id)), v: `${store.version(app)}-${app.today}` } }); }
    if (p === '/api/files' && req.method === 'POST') { const raw = await body(req, 100e6); if (!raw.length) throw new AppError('Fichier vide'); const name = cleanName(url.searchParams.get('name')), mime = cleanMime(req.headers['content-type']); const fid = newId(); await store.outside(() => store.writeFile(fid, raw, mime)); const f = app.tx(() => app.add('files', { id: fid, name, mime, size: raw.length, createdBy: u.id })); return send(res, 200, f); }
    // Gros fichiers en ligne : le navigateur les dépose directement dans le stockage, puis les déclare ici.
    if (p === '/api/files/adresse' && req.method === 'POST') { if (!store.sign) throw new AppError('Introuvable', 404); const b = JSON.parse(await body(req, 1e4)); const mime = cleanMime(b.mime); if (!(b.size > 0 && b.size <= 500e6)) throw new AppError('Fichier limité à 500 Mo', 413); const fid = newId(); const url = await store.outside(() => store.sign(fid, 'put', 36e5, { allowedContentTypes: [mime], maximumSizeInBytes: b.size })); return send(res, 200, { id: fid, url, mime, ticket: mac(`${fid}|${u.id}|${mime}`) }); }
    if (p === '/api/files/depot' && req.method === 'POST') { if (!store.sign) throw new AppError('Introuvable', 404); const b = JSON.parse(await body(req, 1e4)); if (b.ticket !== mac(`${b.id}|${u.id}|${b.mime}`) || app.db.files.some((x) => x.id === b.id)) throw new AppError('Dépôt refusé', 403); const size = await store.outside(() => store.sizeOf(b.id)); return send(res, 200, app.tx(() => app.add('files', { id: b.id, name: cleanName(b.name), mime: b.mime, size, createdBy: u.id }))); }
    const fm = p.match(/^\/api\/files\/([0-9a-f]{32})$/); if (fm) { const f = app.db.files.find((x) => x.id === fm[1]); if (!f || !app.sees(u, 'files', f)) throw new AppError('Fichier introuvable', 404); return () => serve(req, res, f, { dl: url.searchParams.has('dl'), here: url.searchParams.has('ici') }); }
    if (p === '/api/export') { if (u.role !== 'direction') throw new AppError('Accès refusé', 403); const z = {}; for (const c of COLLS) z[`${c}.json`] = strToU8(JSON.stringify(app.db[c].map((d) => app.redact(u, c, c === 'settings' ? app.publicSettings(u) : d)), null, 1)); const files = [...app.db.files]; if (files.reduce((n, f) => n + f.size, 0) > 400e6) throw new AppError('Les fichiers dépassent 400 Mo : exportez-les depuis le stockage'); const day = app.today; app.tx(() => app.audit(u, 'Export complet', 'settings', 'main')); return async () => { for (const f of files) if (await store.hasFile(f.id)) z[`fichiers/${f.id}-${f.name}`] = new Uint8Array(await store.readFile(f.id)); res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="le-quatre-${day}.zip"` }); const t = Buffer.from(zipSync(z, { level: 1 })); for (let i = 0; i < t.length; i += 1e6) res.write(t.subarray(i, i + 1e6)); res.end(); }; }
    throw new AppError('Introuvable', 404);
  }
  // here : la page a besoin des octets eux-mêmes (composition d'un visuel), sans passer par l'adresse du stockage.
  async function serve(req, res, f, { dl, here } = {}) {
    if (store.sign && f.size > 4e6 && !here) { res.writeHead(302, { location: await store.sign(f.id, 'get', 36e5), 'cache-control': 'private, max-age=3000' }); return res.end(); }
    const raw = await store.readFile(f.id), inline = !dl && INLINE.includes(f.mime);
    const part = !dl && f.mime.startsWith('video/') && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''); if (part) { const from = +part[1], to = Math.min(part[2] ? +part[2] : raw.length - 1, raw.length - 1); if (from > to) { res.writeHead(416, { 'content-range': `bytes */${raw.length}` }); return res.end(); } res.writeHead(206, { 'content-type': f.mime, 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${raw.length}`, 'content-length': to - from + 1 }); return res.end(raw.subarray(from, to + 1)); }
    res.writeHead(200, { ...(f.mime.startsWith('video/') ? { 'accept-ranges': 'bytes' } : {}), 'content-type': inline || f.mime === 'image/svg+xml' ? f.mime : 'application/octet-stream', 'content-length': raw.length, 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'private, max-age=3600' }); res.end(raw);
  }
  const failed = (res, e) => { const code = e instanceof AppError ? e.code : e instanceof SyntaxError || e instanceof URIError ? 400 : 500; if (code === 500) console.error(e); if (!res.headersSent) send(res, code, { error: code === 500 ? 'Erreur interne : réessayez' : e.message })(); else res.end(); };

  // Répond aux routes dynamiques. Renvoie false si l'adresse est celle d'un fichier du site.
  async function handle(req, res) {
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-frame-options', 'DENY'); if (baseUrl.startsWith('https')) res.setHeader('strict-transport-security', 'max-age=31536000');
    try {
      const url = new URL(req.url, 'http://x');
      // Retour d'une page d'autorisation : on revient dans le logiciel avec le résultat.
      if (url.pathname === '/api/oauth/retour') { let to; await store.section(async () => { try { const u = await who(req); if (!u) throw new AppError('Connectez-vous puis recommencez', 401); const what = await auth.finish(u, url.searchParams); con.refresh(); to = `ok-${what}`; } catch (e) { to = `erreur-${encodeURIComponent(e.message)}`; } }); res.writeHead(302, { location: `/#connexion-${to}`, 'cache-control': 'no-store' }); res.end(); return true; }
      if (url.pathname.startsWith('/api/')) { await (await store.section(() => api(req, res, url)))(); return true; }
      if (url.pathname === '/webhooks/whatsapp') { await (await store.section(async () => { if (req.method === 'GET') { const v = app.cfg.whatsapp?.verify; const ok = v && url.searchParams.get('hub.verify_token') === v; return () => { res.writeHead(ok ? 200 : 403, { 'content-type': 'text/plain' }); res.end(ok ? url.searchParams.get('hub.challenge') : ''); }; } const ok = con.webhook((await body(req, 1e6)).toString('utf8'), req.headers['x-hub-signature-256']); return () => { res.writeHead(ok ? 200 : 403); res.end(); }; }))(); return true; }
      const pm = url.pathname.match(/^\/p\/([0-9a-f]{32})-(\d+)-([0-9a-f]{64})\.(jpg|webp|mp4)$/); if (pm) { const f = await store.section(async () => app.db.files.find((x) => x.id === pm[1])); if (mac(`${pm[1]}-${pm[2]}`) !== pm[3] || +pm[2] < Date.now() || !f) throw new AppError('Introuvable', 404); await serve(req, res, f); return true; }
      return false;
    } catch (e) { failed(res, e); return true; }
  }
  const tick = () => store.section(() => app.tick());
  return { app, con, handle, failed, tick, setup };
}

// Installation classique : un seul processus, données sur le disque.
export async function start({ dir = process.env.DATA_DIR || './data', port = Number(process.env.PORT) || 3000, baseUrl = process.env.BASE_URL || `http://localhost:${port}`, seedDemo = process.env.DEMO_DATA === '1', timers = true, quiet = false } = {}) {
  const store = new Store(dir); let data = store.load(); if (!data.settings.length) { store.save(await seed(seedDemo)); data = store.load(); }
  const { app, con, handle, failed, tick, setup } = assemble({ store, data, baseUrl, seedDemo, setupCode: process.env.SETUP_CODE || randomBytes(4).toString('hex'), behindProxy: process.env.TRUST_PROXY === '1' });
  if (setup() && !quiet) console.log(`\nPremier démarrage. Ouvrez ${baseUrl} et saisissez ce code d'installation : ${setup()}\n`);
  const server = createServer(async (req, res) => {
    if (await handle(req, res)) return;
    try {
      const url = new URL(req.url, 'http://x'); let file = normalize(join(DIST, decodeURIComponent(url.pathname))); if (file !== DIST && !file.startsWith(DIST + sep)) throw new AppError('Introuvable', 404); if (!extname(file)) file = join(DIST, 'index.html'); if (!existsSync(file)) throw new AppError('Introuvable', 404);
      const raw = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache', 'content-security-policy': CSP }); res.end(raw);
    } catch (e) { failed(res, e); }
  });
  await new Promise((r) => server.listen(port, r)); const ts = [];
  if (timers) { const run = () => { tick().catch((e) => console.error('Tâches automatiques :', e)); try { store.backup(app.today); } catch (e) { console.error('Sauvegarde :', e.message); } }; run(); ts.push(setInterval(run, 6e4), setInterval(() => con.pollMail(), 18e4)); }
  if (!quiet) console.log(`Le Quatre est prêt : ${baseUrl}`);
  const close = () => new Promise((r) => { ts.forEach(clearInterval); server.close(() => { store.close(); r(); }); server.closeAllConnections(); }); return { app, server, store, close, port: server.address().port, setup: setup() };
}

// Vercel : la page est servie par le CDN, cette fonction répond aux routes dynamiques.
export async function cloud({ store, baseUrl, setupCode, seedDemo = false }) {
  await store.init(); const x = assemble({ store, data: {}, baseUrl, seedDemo, setupCode, behindProxy: true });
  store.db = x.app.db; store.onSync = (cfg, rev) => { x.app.rev = rev; if (cfg && x.app.cfg) x.con.refresh(); };
  const first = await seed(seedDemo); if (await store.section(async () => { if (x.app.db.settings.length) return false; store.save(first); return true; })) { store.rev = -1; await store.section(async () => {}); }
  // Une seule instance à la fois lance les tâches automatiques, au plus une fois par minute.
  x.background = async () => { try { if (await store.claim('taches', 55e3)) await x.tick(); if (x.app.cfg?.imap?.host && await store.claim('courrier', 17e4)) await x.con.pollMail(); } catch (e) { console.error('Tâches automatiques :', e); } };
  return x;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const s = await start(); for (const x of ['SIGTERM', 'SIGINT']) process.on(x, () => s.close().then(() => process.exit(0))); }
