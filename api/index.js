// Point d'entrée Vercel. Les pages sont servies depuis dist, tout le reste arrive ici.
import { waitUntil } from '@vercel/functions';
import { cloud } from '../server/index.js';
import { CloudStore } from '../server/store-cloud.js';

// L'intégration de la base peut préfixer le nom de la variable : on retient la première adresse Postgres, de préférence groupée.
const database = () => { const e = process.env; if (e.DATABASE_URL || e.POSTGRES_URL) return e.DATABASE_URL || e.POSTGRES_URL; const l = Object.keys(e).filter((k) => /^postgres(ql)?:\/\//.test(e[k])).sort(); return e[l.find((k) => !/UNPOOLED|NON_POOLING|NO_SSL|PRISMA/.test(k)) || l[0]]; };
const blobEnv = () => { const e = process.env; for (const n of ['BLOB_READ_WRITE_TOKEN', 'BLOB_STORE_ID']) { const k = Object.keys(e).find((x) => x.endsWith(n)); if (k && !e[n]) e[n] = e[k]; } return e.BLOB_READ_WRITE_TOKEN || e.BLOB_STORE_ID; };

let ready;
function boot() {
  const url = database(), secret = process.env.APP_SECRET;
  // Tout ce qui manque est annoncé en une fois.
  const miss = [!url && 'une base Postgres (Neon) reliée au projet', !blobEnv() && 'un espace Blob privé relié au projet', !(secret?.length >= 16) && (secret ? 'une variable APP_SECRET d’au moins 16 caractères' : 'la variable APP_SECRET')].filter(Boolean);
  if (miss.length) throw new Error(`Réglages Vercel à compléter, puis redéployer. Il manque : ${miss.join(' ; ')}.`);
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return cloud({ store: new CloudStore({ url, secret }), baseUrl: process.env.BASE_URL || `https://${host}`, setupCode: process.env.SETUP_CODE || secret, seedDemo: process.env.DEMO_DATA === '1' });
}

export default async function handler(req, res) {
  let x; try { x = await (ready ||= Promise.resolve().then(boot)); }
  catch (e) { ready = null; console.error(e); res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); const known = /^Réglages Vercel/.test(e.message); return res.end(JSON.stringify({ error: known ? e.message : 'Base de données injoignable : vérifiez la connexion dans Vercel' })); }
  // Appel planifié (Vercel Cron ou autre service). Sans effet s'il vient de passer.
  if (req.url.split('?')[0] === '/api/taches') { await x.background(); res.writeHead(204); return res.end(); }
  if (!(await x.handle(req, res))) { res.writeHead(404); res.end(); }
  waitUntil(x.background());
}
