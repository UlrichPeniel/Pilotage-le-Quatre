// Images IA (Google Gemini) et modèles de marque Canva.
import { call, wait } from './http.js';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';
export const gemini = ({ key, model = 'gemini-3.1-flash-image', read }) => async ({ prompt, refs = [], ratio, count }) => {
  const parts = [{ text: prompt }]; for (const f of refs) parts.push({ inline_data: { mime_type: f.mime, data: (await read(f.id)).toString('base64') } });
  const one = async () => {
    let j; try { ({ j } = await call(`${GEMINI}/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: ratio, imageSize: '1K' } } }) }, false, 12e4)); }
    catch (e) { if (e.status === 429) throw new Error('Limite d’usage de Google atteinte : réessayez plus tard ou activez la facturation'); if ([401, 403].includes(e.status)) throw new Error('Clé Google refusée : vérifiez Paramètres'); throw e; }
    const p = (j.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).find((x) => x.inlineData || x.inline_data); const d = p?.inlineData || p?.inline_data; if (!d) throw new Error('L’IA n’a pas produit d’image : décrivez la scène autrement'); return { mime: d.mimeType || d.mime_type || 'image/png', raw: Buffer.from(d.data, 'base64') };
  };
  const all = await Promise.allSettled(Array.from({ length: count }, one)); const ok = all.filter((x) => x.status === 'fulfilled').map((x) => x.value); if (!ok.length) throw all[0].reason; return ok;
};

const CANVA = 'https://api.canva.com/rest/v1';
export const canva = ({ token, read }) => {
  const h = { authorization: `Bearer ${token}` }; const get = async (p) => (await call(CANVA + p, { headers: h })).j; const send = async (p, b) => (await call(CANVA + p, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify(b) })).j;
  const job = async (path, j) => { for (let i = 0; i < 60; i++) { if (j.status === 'success') return j; if (j.status === 'failed') throw new Error(`Canva : ${j.error?.message || 'demande refusée'}`); await wait(Math.min(1000 + i * 250, 4000)); j = (await get(`${path}/${j.id}`)).job; } throw new Error('Canva met trop de temps à répondre'); };
  return {
    async templates() { const out = []; let next = ''; do { const r = await get(`/brand-templates?dataset=non_empty&limit=100&sort_by=modified_descending${next && `&continuation=${encodeURIComponent(next)}`}`); out.push(...(r.items || [])); next = r.continuation || ''; } while (next && out.length < 300); return out.map((t) => ({ id: t.id, title: t.title || 'Sans titre' })); },
    async fields(id) { const { dataset = {} } = await get(`/brand-templates/${encodeURIComponent(id)}/dataset`); return Object.entries(dataset).filter(([, v]) => ['text', 'image'].includes(v.type)).map(([name, v]) => ({ name, type: v.type })); },
    async fill({ templateId, values, size, brand }) {
      const data = {}; for (const [k, v] of Object.entries(values)) { if (v.type === 'text') { data[k] = v; continue; } const { j } = await call(`${CANVA}/asset-uploads`, { method: 'POST', headers: { ...h, 'content-type': 'application/octet-stream', 'Asset-Upload-Metadata': JSON.stringify({ name_base64: Buffer.from('Le Quatre').toString('base64') }) }, body: await read(v.file.id) }, false, 12e4); data[k] = { type: 'image', asset_id: (await job('/asset-uploads', j.job)).asset.id }; }
      const d = await job('/autofills', (await send('/autofills', { brand_template_id: templateId, title: brand?.name, data })).job); const e = await job('/exports', (await send('/exports', { design_id: d.result.design.id, format: { type: 'jpg', quality: 90, width: size.w } })).job);
      let r; try { r = await fetch(e.urls[0], { signal: AbortSignal.timeout(6e4) }); } catch { /* traité ci-dessous */ } if (!r?.ok) throw new Error('Téléchargement depuis Canva impossible, réessayez'); return { mime: 'image/jpeg', raw: Buffer.from(await r.arrayBuffer()), pages: e.urls.length };
    },
  };
};
