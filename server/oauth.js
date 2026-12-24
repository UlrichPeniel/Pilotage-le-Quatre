// Connexion des comptes TikTok, X, YouTube et Canva par leur page d'autorisation officielle.
import { createHash } from 'node:crypto';
import { AppError } from '../core/app.js';
import { NETWORKS } from '../core/rules.js';
import { call } from './http.js';

const basic = (k) => ({ authorization: `Basic ${Buffer.from(`${k.id}:${k.secret}`).toString('base64')}` });
const PROVIDERS = {
  tiktok: { name: 'TikTok', cfg: 'tiktok', page: 'https://www.tiktok.com/v2/auth/authorize/', token: 'https://open.tiktokapis.com/v2/oauth/token/', scope: 'user.info.basic,video.publish', idName: 'client_key' },
  x: { name: 'X', cfg: 'x', page: 'https://x.com/i/oauth2/authorize', token: 'https://api.x.com/2/oauth2/token', scope: 'tweet.read tweet.write users.read media.write offline.access', pkce: true, basic: true },
  youtube: { name: 'YouTube', cfg: 'google', page: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'https://www.googleapis.com/auth/youtube.upload', extra: { access_type: 'offline', prompt: 'consent' }, pkce: true },
  canva: { name: 'Canva', cfg: 'canva', page: 'https://www.canva.com/api/oauth/authorize', token: 'https://api.canva.com/rest/v1/oauth/token', scope: 'design:content:read design:content:write design:meta:read brandtemplate:meta:read brandtemplate:content:read asset:read asset:write', pkce: true, basic: true },
};

export function oauth({ app, mac, baseUrl }) {
  const back = `${baseUrl}/api/oauth/retour`; const busy = new Map();
  const keys = (p) => { const c = app().cfg[p.cfg] || {}; if (!c.clientId || !c.secret) throw new AppError(`Renseignez d’abord l’identifiant et la clé secrète de l’application ${p.name} dans Paramètres, Connexions`); return { id: c.clientId, secret: c.secret }; };
  const ask = async (p, k, body) => {
    const form = new URLSearchParams({ ...body, ...(p.basic ? {} : { [p.idName || 'client_id']: k.id, client_secret: k.secret }) }); const { j } = await call(p.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(p.basic ? basic(k) : {}) }, body: form.toString() });
    if (!j.access_token) throw new Error(j.error_description || j.error || `${p.name} n’a pas donné d’accès`); return { token: j.access_token, ...(j.refresh_token ? { refresh: j.refresh_token } : {}), expiresAt: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  };
  const target = (what, id) => { if (what === 'canva') return null; const a = app().db.accounts.find((x) => x.id === id); if (!a || NETWORKS[a.channel]?.oauth !== what) throw new AppError('Compte introuvable'); return a; };
  const save = (what, id, t) => app().tx(() => (what === 'canva' ? app().set('settings', 'main', { canva: { ...app().cfg.canva, ...t } }) : app().set('accounts', id, t)));

  return {
    // Le jeton « state » est signé et lié à la personne connectée : une autre session ne peut pas s'en servir.
    start(u, what, id = '') {
      if (u.role !== 'direction') throw new AppError('Accès refusé', 403); const p = Object.hasOwn(PROVIDERS, what) && PROVIDERS[what]; if (!p) throw new AppError('Service inconnu'); target(what, id); const k = keys(p); const head = `${what}.${id}.${Date.now() + 6e5}`, state = `${head}.${mac(`oauth|${head}|${u.id}`)}`; const url = new URL(p.page);
      for (const [n, v] of Object.entries({ response_type: 'code', [p.idName || 'client_id']: k.id, redirect_uri: back, scope: p.scope, state, ...p.extra, ...(p.pkce ? { code_challenge: createHash('sha256').update(mac(`pkce|${state}`)).digest('base64url'), code_challenge_method: 'S256' } : {}) })) url.searchParams.set(n, v); return url.href;
    },
    async finish(u, q) {
      const state = q.get('state') || '', [what, id, until, sign] = state.split('.'); const p = Object.hasOwn(PROVIDERS, what) && PROVIDERS[what]; if (!p || u.role !== 'direction' || sign !== mac(`oauth|${what}.${id}.${until}|${u.id}`) || +until < Date.now()) throw new AppError('Demande de connexion expirée : recommencez', 403);
      if (!q.get('code')) throw new AppError(`Connexion à ${p.name} annulée`); target(what, id); const t = await ask(p, keys(p), { grant_type: 'authorization_code', code: q.get('code'), redirect_uri: back, ...(p.pkce ? { code_verifier: mac(`pkce|${state}`) } : {}) });
      save(what, id, { ...t, connectedAt: app().now }); app().tx(() => app().audit(u, `Compte ${p.name} relié`, what === 'canva' ? 'settings' : 'accounts', id || 'main')); return what;
    },
    // Renouvelle le jeton s'il expire bientôt. Appelé pendant que la base est réservée : un jeton à usage unique n'est jamais utilisé deux fois.
    fresh(what, id) {
      const key = `${what}/${id || ''}`; const go = async () => {
        const cur = what === 'canva' ? app().cfg.canva || {} : target(what, id); const p = PROVIDERS[what]; if (!cur.token) throw new Error(`Compte ${p.name} non connecté`); if (!cur.expiresAt || cur.expiresAt > Date.now() + 6e5) return cur; if (!cur.refresh) throw new Error(`Connexion ${p.name} expirée : reconnectez le compte`);
        let t; try { t = await ask(p, keys(p), { grant_type: 'refresh_token', refresh_token: cur.refresh }); } catch (e) { throw new Error(`Connexion ${p.name} expirée : reconnectez le compte (${e.message})`); } save(what, id, t); return { ...cur, ...t };
      };
      const r = (busy.get(key) || Promise.resolve()).catch(() => {}).then(go); busy.set(key, r); return r;
    },
  };
}
