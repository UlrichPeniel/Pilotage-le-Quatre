import { DatabaseSync } from 'node:sqlite';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { COLLS } from '../core/schema.js';

export const SECRET = ['settings', 'accounts']; // contiennent mots de passe et jetons : chiffrés au repos

export class Vault {
  enc(s) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', this.key, iv); return 'enc:' + Buffer.concat([iv, c.update(s, 'utf8'), c.final(), c.getAuthTag()]).toString('base64'); }
  dec(s) { if (!s.startsWith('enc:')) return s; const b = Buffer.from(s.slice(4), 'base64'), d = createDecipheriv('aes-256-gcm', this.key, b.subarray(0, 12)); d.setAuthTag(b.subarray(-16)); return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8'); }
}

// Stockage sur le disque du serveur (installation classique ou Docker).
export class Store extends Vault {
  constructor(dir) {
    super(); this.dir = dir; this.fails = new Map(); for (const d of ['', 'files', 'backups']) mkdirSync(join(dir, d), { recursive: true, mode: 0o700 });
    const kf = join(dir, 'secret.key'); if (!existsSync(kf)) writeFileSync(kf, randomBytes(32), { mode: 0o600 }); this.key = readFileSync(kf);
    this.sql = new DatabaseSync(join(dir, 'le-quatre.db'));
    this.sql.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS docs(coll TEXT, id TEXT, json TEXT NOT NULL, PRIMARY KEY(coll,id)); CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user TEXT NOT NULL, until INTEGER NOT NULL);');
    this.put = this.sql.prepare('INSERT INTO docs VALUES(?,?,?) ON CONFLICT(coll,id) DO UPDATE SET json=excluded.json'); this.rm = this.sql.prepare('DELETE FROM docs WHERE coll=? AND id=?');
  }
  load() { const data = Object.fromEntries(COLLS.map((c) => [c, []])); for (const r of this.sql.prepare('SELECT * FROM docs ORDER BY rowid').all()) data[r.coll]?.push(JSON.parse(SECRET.includes(r.coll) ? this.dec(r.json) : r.json)); return data; }
  save(changes) {
    this.sql.exec('BEGIN IMMEDIATE');
    try { for (const { c, id, doc } of changes) { if (doc) { const j = JSON.stringify(doc); this.put.run(c, id, SECRET.includes(c) ? this.enc(j) : j); } else this.rm.run(c, id); } this.sql.exec('COMMIT'); } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
  }
  backup(day) { const f = join(this.dir, 'backups', `le-quatre-${day}.db`); if (existsSync(f)) return; this.sql.prepare('VACUUM INTO ?').run(f); const all = readdirSync(join(this.dir, 'backups')).filter((x) => /^le-quatre-\d{4}-\d\d-\d\d\.db$/.test(x)).sort(); for (const x of all.slice(0, -30)) unlinkSync(join(this.dir, 'backups', x)); }
  file(id) { return join(this.dir, 'files', id); }
  readFile(id) { return readFile(this.file(id)); }
  writeFile(id, raw) { return writeFile(this.file(id), raw, { mode: 0o600 }); }
  hasFile(id) { return existsSync(this.file(id)); }
  close() { this.sql.close(); }
  // Un seul processus écrit : aucune réservation n'est nécessaire.
  async section(fn) { return fn(); }
  async outside(fn) { return fn(); }
  version(app) { return app.rev; }
  async addSession(hash, user, until) { this.sql.prepare('DELETE FROM sessions WHERE until<?').run(Date.now()); this.sql.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash, user, until); }
  async sessionUser(hash) { return this.sql.prepare('SELECT user FROM sessions WHERE hash=? AND until>?').get(hash, Date.now())?.user; }
  async dropSession(hash) { this.sql.prepare('DELETE FROM sessions WHERE hash=?').run(hash); }
  async dropUserSessions(user, except = '') { this.sql.prepare('DELETE FROM sessions WHERE user=? AND hash<>?').run(user, except); }
  async limited(k) { const l = (this.fails.get(k) || []).filter((t) => t > Date.now() - 9e5); this.fails.set(k, l); if (this.fails.size > 5000) this.fails.clear(); return l.length >= 8; }
  async fail(k) { this.fails.set(k, [...(this.fails.get(k) || []), Date.now()]); }
  async clearFails(k) { this.fails.delete(k); }
}
