// Point d'entrée Vercel. Les pages sont servies depuis dist, tout le reste arrive ici.
import { waitUntil } from '@vercel/functions';
import { cloud } from '../server/index.js';
import { CloudStore } from '../server/store-cloud.js';

let ready;
function boot() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL, secret = process.env.APP_SECRET;
  if (!url) throw new Error('Base de données absente : reliez une base Postgres au projet dans Vercel, puis redéployez');
  if (!secret || secret.length < 16) throw new Error('Variable APP_SECRET absente ou trop courte (16 caractères au minimum)');
  if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) throw new Error('Stockage des fichiers absent : reliez un espace Blob privé au projet dans Vercel, puis redéployez');
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return cloud({ store: new CloudStore({ url, secret }), baseUrl: process.env.BASE_URL || `https://${host}`, setupCode: process.env.SETUP_CODE || secret, seedDemo: process.env.DEMO_DATA === '1' });
}

export default async function handler(req, res) {
  let x; try { x = await (ready ||= Promise.resolve().then(boot)); }
  catch (e) { ready = null; console.error(e); res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); const known = /^(Base|Variable|Stockage)/.test(e.message); return res.end(JSON.stringify({ error: known ? e.message : 'Base de données injoignable : vérifiez la connexion dans Vercel' })); }
  // Appel planifié (Vercel Cron ou autre service). Sans effet s'il vient de passer.
  if (req.url.split('?')[0] === '/api/taches') { await x.background(); res.writeHead(204); return res.end(); }
  if (!(await x.handle(req, res))) { res.writeHead(404); res.end(); }
  waitUntil(x.background());
}
