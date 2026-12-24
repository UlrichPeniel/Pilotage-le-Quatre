// Deux façons de parler au cœur métier : le serveur, ou l'aperçu de démonstration qui tourne dans la page.
const H = { 'x-le-quatre': '1' };
async function http(path, body, extra = {}) {
  let r; try { r = await fetch('/api' + path, body === undefined ? { headers: H } : { method: 'POST', headers: { ...H, 'content-type': 'application/json', ...extra }, body: body instanceof Blob ? body : JSON.stringify(body) }); } catch { throw new Error('Connexion au serveur perdue'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Erreur'), { status: r.status }); return j;
}
// En ligne, un gros fichier va directement au stockage : la fonction serveur n'accepte que 4,5 Mo.
let direct; async function sendFile(f) {
  direct ??= (await http('/hello')).direct; const mime = f.type || 'application/octet-stream';
  if (!direct || f.size < 4e6) return http(`/files?name=${encodeURIComponent(f.name)}`, f, { 'content-type': mime });
  const t = await http('/files/adresse', { mime, size: f.size }); const r = await fetch(t.url, { method: 'PUT', headers: { 'content-type': t.mime }, body: f }).catch(() => null); if (!r?.ok) throw new Error('Envoi du fichier interrompu, réessayez');
  return http('/files/depot', { id: t.id, mime: t.mime, ticket: t.ticket, name: f.name });
}
const server = {
  hello: () => http('/hello'), state: (v) => http(`/state?v=${v || ''}`), do: (op, coll, id, data) => http('/do', { op, coll, id, data }), auth: (path, b) => http(path, b),
  upload: sendFile, blob: async (id) => { const r = await fetch(`/api/files/${id}?ici`); if (!r.ok) throw new Error('Fichier introuvable'); return r.blob(); }, url: (id, dl) => `/api/files/${id}${dl ? '?dl' : ''}`,
  save: async (name, data) => { const u = URL.createObjectURL(new Blob([data])); const a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1e4); }, open: (id) => window.open(`/api/files/${id}`, '_blank', 'noopener'),
};
// Mode essai : tout reste dans ce navigateur (IndexedDB), rien n'est envoyé.
const idb = (() => { let d; const open = () => (d ??= new Promise((ok, no) => { const r = indexedDB.open('lq-essai', 1); r.onupgradeneeded = () => r.result.createObjectStore('x'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); const q = async (mode, f) => { const s = (await open()).transaction('x', mode).objectStore('x'); return new Promise((ok, no) => { const r = f(s); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }; return { put: (k, v) => q('readwrite', (s) => s.put(v, k)), clear: () => q('readwrite', (s) => s.clear()), get: (k) => q('readonly', (s) => s.get(k)), keys: () => q('readonly', (s) => s.getAllKeys()) }; })();
async function demoApi() {
  const [{ App }, { demo }] = await Promise.all([import('../../core/app.js'), import('../../core/seed.js')]); let n = 0; const id = () => `d${(++n).toString(36)}${Math.random().toString(36).slice(2, 8)}`; const blobs = new Map(); const now = () => new Date().toISOString();
  const env = { demo: true, now, id, token: () => ({ token: id() + id(), hash: '' }), status: () => ({ mail: true, whatsapp: true, ai: !!env.ai, image: true, canva: true, publish: true }), mail: async () => ({ id: id() }), whatsapp: async () => ({ id: id() }), publish: async () => { await new Promise((r) => setTimeout(r, 700)); return { id: id(), simulated: true }; } };
  const old = __ESSAI__ ? await idb.get('base').catch(() => null) : null; const app = new App(old?.db || demo(now().slice(0, 10), id), env); let me = old?.me || app.db.users.find((u) => u.role === 'direction').id;
  const keep = (i, f) => { blobs.set(i, { f, u: URL.createObjectURL(f) }); if (__ESSAI__) idb.put('f:' + i, f).catch(() => {}); }; let due = false; const save = () => { if (!__ESSAI__ || due) return; due = true; queueMicrotask(() => { due = false; idb.put('base', { db: app.db, me }).catch(() => {}); }); }; env.persist = save;
  if (old) for (const k of await idb.keys()) if (k.startsWith('f:')) { const f = await idb.get(k); blobs.set(k.slice(2), { f, u: URL.createObjectURL(f) }); } const cap = (k) => (window.claude?.use ? window.claude.use(k).catch(() => null) : Promise.resolve(null));
  cap('sample').then((s) => { if (s) { env.ai = async (p) => { try { return (await s(p)).text; } catch (e) { throw new Error(e.code === 'rate_limited' ? 'Limite d’usage atteinte, réessayez plus tard' : 'Génération refusée ou indisponible'); } }; app.rev++; } }); const user = () => app.db.users.find((u) => u.id === me); const st = () => ({ ...app.state(user()), v: `${app.rev}-${me}`, people: app.db.users.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name, role: u.role })) });
  // Images, Canva et TikTok simulés : la démonstration n'appelle aucun service.
  const hold = (f) => { const i = id(); keep(i, f); return { id: i, name: f.name, mime: f.type, size: f.size }; }; const slow = () => new Promise((r) => setTimeout(r, 900)); const V = () => import('./visual.js'), D = () => import('../../core/designs.js');
  env.image = async ({ ratio, count, brand }) => { const { colorOf, SIZES } = await D(); await slow(); const S = Object.values(SIZES).find((x) => x.r === ratio); const out = []; for (let n = 0; n < count; n++) { const c = document.createElement('canvas'); c.width = S.w; c.height = S.h; const g = c.getContext('2d'), a = colorOf(brand, 'c1'), b = colorOf(brand, 'c2'); const sky = g.createLinearGradient(0, 0, 0, S.h); sky.addColorStop(0, b); sky.addColorStop(1, a); g.fillStyle = sky; g.fillRect(0, 0, S.w, S.h); g.globalAlpha = 0.55; g.fillStyle = '#fff'; g.beginPath(); g.arc(S.w * (0.3 + 0.17 * n), S.h * 0.3, S.w * 0.13, 0, 7); g.fill(); g.fillStyle = a; for (let l = 0; l < 4; l++) { g.beginPath(); g.moveTo(0, S.h); for (let x = 0; x <= S.w; x += 20) g.lineTo(x, S.h * (0.5 + l * 0.12) + Math.sin(x / (170 + 40 * l) + n * 2 + l) * S.h * 0.05); g.lineTo(S.w, S.h); g.fill(); } const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)); out.push(hold(new File([blob], `image-simulee-${n + 1}.jpg`, { type: 'image/jpeg' }))); } return out; };
  env.canva = { templates: async () => [{ id: 'bande', title: 'Annonce produit (exemple)' }, { id: 'cadre', title: 'Citation (exemple)' }], fields: async () => [{ name: 'Titre', type: 'text' }, { name: 'Texte', type: 'text' }, { name: 'Photo', type: 'image' }], fill: async ({ templateId, values: v, size, brand }) => { const [{ makeVisual }, { PRESETS, SIZES }] = await Promise.all([V(), D()]); await slow(); return hold(await makeVisual({ design: PRESETS[templateId], brand, size: Object.keys(SIZES).find((k) => SIZES[k].w === size.w && SIZES[k].h === size.h), titre: v.Titre?.text, texte: v.Texte?.text, photoId: v.Photo?.file.id })); } };
  env.creator = async (a) => ({ name: a.handle, privacy: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY'], comment: true, duet: true, stitch: true, max: 600 });
  app.tick(); setInterval(() => app.tick(), 30000);
  return {
    demo: true, hello: async () => ({}), state: async (v) => (v === `${app.rev}-${me}` ? { same: true } : st()), as: (x) => { me = x; save(); }, reset: () => idb.clear(),
    do: async (op, coll, i, data) => { const u = user(); const r = op === 'create' ? app.create(u, coll, data) : op === 'update' ? app.update(u, coll, i, data) : op === 'remove' ? app.remove(u, coll, i) : await app.act(u, op, data); return { result: r ?? null, state: st() }; },
    upload: async (f) => { const d = app.tx(() => app.add('files', { name: f.name, mime: f.type, size: f.size, createdBy: me })); keep(d.id, f); return d; }, url: (i) => blobs.get(i)?.u || '', blob: async (i) => { const b = blobs.get(i); if (!b) throw new Error('Fichier introuvable'); return b.f; },
    save: async (name, data) => { if (__ESSAI__) return server.save(name, data); const d = await cap('downloads'); if (d) { try { await d.save({ filename: name, data: new Blob([data]) }); } catch (e) { if (e.code !== 'declined') throw new Error('Téléchargement refusé'); } } else throw new Error('Le téléchargement n’est pas disponible dans cette vue'); }, open(i) { const b = blobs.get(i); if (b) this.save(b.f.name, b.f); },
  };
}
export const api = __DEMO__ ? await demoApi() : server;
export const DEMO = __DEMO__, ESSAI = __ESSAI__;
