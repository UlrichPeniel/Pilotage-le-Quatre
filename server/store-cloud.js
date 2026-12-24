// Stockage en ligne pour Vercel : base Postgres pour les données, Vercel Blob (privé) pour les fichiers.
// Plusieurs instances peuvent tourner en même temps. Chaque requête réserve la base, se met à jour,
// agit, enregistre, puis libère. Les appels lents (IA, réseaux, e-mail) se font hors réservation.
import { AsyncLocalStorage } from 'node:async_hooks';
import { scryptSync } from 'node:crypto';
import pg from 'pg';
import { put, get, head, issueSignedToken, presignUrl } from '@vercel/blob';
import { COLLS } from '../core/schema.js';
import { SECRET, Vault } from './store.js';

const LOCK = 440044;
const TABLES = `CREATE TABLE IF NOT EXISTS docs(coll text NOT NULL, id text NOT NULL, json text NOT NULL, rev bigint NOT NULL, gone boolean NOT NULL DEFAULT false, seq bigserial, PRIMARY KEY(coll, id));
CREATE INDEX IF NOT EXISTS docs_rev ON docs(rev);
CREATE TABLE IF NOT EXISTS sessions(hash text PRIMARY KEY, usr text NOT NULL, until bigint NOT NULL);
CREATE TABLE IF NOT EXISTS fails(k text NOT NULL, at bigint NOT NULL);
CREATE TABLE IF NOT EXISTS meta(k text PRIMARY KEY, v bigint NOT NULL);
INSERT INTO meta VALUES('rev', 0) ON CONFLICT DO NOTHING;`;

export class CloudStore extends Vault {
  constructor({ url, secret, blob = { put, get, head, issueSignedToken, presignUrl } }) {
    super(); this.key = scryptSync(secret, 'le-quatre', 32); this.blob = blob; this.als = new AsyncLocalStorage(); this.queue = Promise.resolve(); this.rev = -1; this.db = Object.fromEntries(COLLS.map((c) => [c, []])); this.onSync = () => {};
    this.pool = new pg.Pool({ connectionString: url, max: 2, idleTimeoutMillis: 5000, connectionTimeoutMillis: 15000 }); this.pool.on('error', (e) => console.error('Base de données :', e.message));
  }
  async init() { const c = await this.pool.connect(); try { await c.query('BEGIN'); await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK]); await c.query(TABLES); await c.query('COMMIT'); } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); } }

  async open(s) {
    let free; const before = this.queue; this.queue = new Promise((r) => { free = r; }); await before;
    try { s.c = await this.pool.connect(); try { await s.c.query('BEGIN'); await s.c.query('SELECT pg_advisory_xact_lock($1)', [LOCK]); await this.sync(s.c); } catch (e) { s.c.release(e); throw e; } } catch (e) { free(); throw e; }
    s.free = free; s.changes = []; s.open = true; this.cur = s;
  }
  async shut(s) {
    s.open = false; this.cur = null;
    try { if (s.changes.length) { const rev = this.rev + 1; const last = new Map(s.changes.map((x) => [`${x.c}/${x.id}`, x])); for (const { c, id, doc } of last.values()) { const j = doc ? JSON.stringify(doc) : ''; await s.c.query('INSERT INTO docs(coll,id,json,rev,gone) VALUES($1,$2,$3,$4,$5) ON CONFLICT(coll,id) DO UPDATE SET json=excluded.json, rev=excluded.rev, gone=excluded.gone', [c, id, doc && SECRET.includes(c) ? this.enc(j) : j, rev, !doc]); } await s.c.query("UPDATE meta SET v=$1 WHERE k='rev'", [rev]); await s.c.query('COMMIT'); this.rev = rev; this.onSync(false, rev); } else await s.c.query('COMMIT'); s.c.release(); }
    catch (e) { this.rev = -1; s.c.release(e); throw e; } finally { s.free(); }
  }
  // Récupère ce que les autres instances ont écrit. Après un échec d'enregistrement, tout est relu.
  async sync(c) {
    const rev = Number((await c.query("SELECT v FROM meta WHERE k='rev'")).rows[0].v); if (rev === this.rev) return; const all = this.rev < 0; if (all) for (const k of COLLS) this.db[k].length = 0; let cfg = all;
    for (const r of (await c.query('SELECT coll, id, json, gone FROM docs WHERE rev>$1 ORDER BY seq', [this.rev])).rows) { const l = this.db[r.coll]; if (!l) continue; if (r.coll === 'settings') cfg = true; const i = l.findIndex((x) => x.id === r.id); if (r.gone) { if (i >= 0) l.splice(i, 1); continue; } const doc = JSON.parse(SECRET.includes(r.coll) ? this.dec(r.json) : r.json); if (i < 0) l.push(doc); else l[i] = doc; }
    this.rev = rev; this.onSync(cfg, rev);
  }
  async section(fn) { const s = {}; await this.open(s); return this.als.run(s, async () => { try { return await fn(); } finally { if (s.open) await this.shut(s); } }); }
  async outside(fn) { const s = this.als.getStore(); if (!s?.open) return fn(); await this.shut(s); try { return await fn(); } finally { await this.open(s); } }
  // Numéro de version que portera la base une fois cette requête enregistrée.
  version() { return this.rev + (this.als.getStore()?.changes?.length ? 1 : 0); }
  save(changes) { if (!this.cur) throw new Error('écriture hors réservation'); this.cur.changes.push(...changes); }
  q(t, v) { return (this.als.getStore()?.open ? this.als.getStore().c : this.pool).query(t, v); }
  // Vrai si personne n'a lancé cette tâche depuis `gap` millisecondes.
  async claim(k, gap) { const now = Date.now(); return (await this.pool.query('INSERT INTO meta VALUES($1,$2) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE meta.v<=$3 RETURNING k', [k, now, now - gap])).rowCount > 0; }

  async addSession(hash, user, until) { await this.q('DELETE FROM sessions WHERE until<$1', [Date.now()]); await this.q('INSERT INTO sessions VALUES($1,$2,$3)', [hash, user, until]); }
  async sessionUser(hash) { return (await this.q('SELECT usr FROM sessions WHERE hash=$1 AND until>$2', [hash, Date.now()])).rows[0]?.usr; }
  async dropSession(hash) { await this.q('DELETE FROM sessions WHERE hash=$1', [hash]); }
  async dropUserSessions(user, except = '') { await this.q('DELETE FROM sessions WHERE usr=$1 AND hash<>$2', [user, except]); }
  async limited(k) { await this.q('DELETE FROM fails WHERE at<$1', [Date.now() - 9e5]); return Number((await this.q('SELECT count(*) n FROM fails WHERE k=$1', [k])).rows[0].n) >= 8; }
  async fail(k) { await this.q('INSERT INTO fails VALUES($1,$2)', [k, Date.now()]); }
  async clearFails(k) { await this.q('DELETE FROM fails WHERE k=$1', [k]); }

  path(id) { return `fichiers/${id}`; }
  async readFile(id) { const r = await this.blob.get(this.path(id), { access: 'private' }); if (!r?.stream) throw new Error('Fichier absent du stockage'); return Buffer.from(await new Response(r.stream).arrayBuffer()); }
  async writeFile(id, raw, mime) { await this.blob.put(this.path(id), raw, { access: 'private', contentType: mime, addRandomSuffix: false }); }
  async hasFile(id) { try { return !!(await this.blob.head(this.path(id))); } catch { return false; } }
  async sizeOf(id) { return (await this.blob.head(this.path(id))).size; }
  async sign(id, operation, ms, extra = {}) { const pathname = this.path(id), validUntil = Date.now() + ms; const t = await this.blob.issueSignedToken({ pathname, operations: [operation], validUntil, ...extra }); return (await this.blob.presignUrl(t, { operation, pathname, access: 'private', validUntil, ...extra, ...(operation === 'put' ? { addRandomSuffix: false } : {}) })).presignedUrl; }
  close() { return this.pool.end(); }
}
