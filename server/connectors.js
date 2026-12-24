// Services externes. Chacun n'est actif que si ses réglages sont remplis dans Paramètres.
import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import Anthropic from '@anthropic-ai/sdk';
import { createHmac, timingSafeEqual } from 'node:crypto';

const GRAPH = 'https://graph.facebook.com/v26.0';
const LINKEDIN_VERSION = process.env.LINKEDIN_VERSION || '202611';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// final : appel qui met le post en ligne. Si la réponse se perd, on ne sait pas s'il est parti.
async function call(url, opt = {}, final = false) {
  let r; try { r = await fetch(url, { ...opt, signal: AbortSignal.timeout(45000) }); } catch (e) { throw Object.assign(new Error('Le service ne répond pas'), { uncertain: final }); }
  const t = await r.text(); let j = {}; try { j = t ? JSON.parse(t) : {}; } catch { /* réponse non JSON */ }
  if (!r.ok) throw Object.assign(new Error(j.error?.error_user_msg || j.error?.message || j.message || `Refus du service (${r.status})`), { uncertain: final && r.status >= 500 }); return { j, headers: r.headers };
}
const post = (url, body, token, final) => call(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) }, final);

export function connectors(env, app, store) {
  const cfg = () => app().cfg;
  const refresh = () => {
    const c = cfg(); const s = c.smtp || {}, w = c.whatsapp || {}, key = c.anthropic?.key || process.env.ANTHROPIC_API_KEY;
    env.mail = s.host && s.from ? async ({ to, subject, body, attachments }) => { const t = nodemailer.createTransport({ host: s.host, port: Number(s.port) || 587, secure: Number(s.port) === 465, requireTLS: Number(s.port) !== 465, auth: s.user ? { user: s.user, pass: s.pass } : undefined, connectionTimeout: 15000, socketTimeout: 30000 }); const r = await t.sendMail({ from: s.from, to, subject, text: body, attachments: (attachments || []).map((a) => ({ filename: a.filename, content: a.content, encoding: 'base64', contentType: 'application/pdf' })) }); return { id: r.messageId }; } : null;
    env.whatsapp = w.phoneId && w.token ? async ({ to, kind, vars }) => { const name = kind === 'invoice' ? w.templateInvoice : w.templateQuote; if (!name) throw new Error('Nom du modèle WhatsApp approuvé manquant dans Paramètres'); const { j } = await post(`${GRAPH}/${encodeURIComponent(w.phoneId)}/messages`, { messaging_product: 'whatsapp', to: to.replace(/[^\d+]/g, ''), type: 'template', template: { name, language: { code: w.lang || 'fr' }, components: [{ type: 'body', parameters: vars.map((text) => ({ type: 'text', text })) }] } }, w.token); return { id: j.messages?.[0]?.id }; } : null;
    env.ai = key ? async (prompt) => {
      const client = new Anthropic({ apiKey: key });
      try {
        const r = await client.beta.messages.create({ model: c.anthropic?.model || 'claude-opus-5-6', max_tokens: 16000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', output_config: { effort: 'medium' }, messages: [{ role: 'user', content: prompt }] });
        if (r.stop_reason === 'refusal') throw new Error('L’IA a refusé cette demande : reformulez le brief'); if (r.stop_reason === 'max_tokens') throw new Error('Réponse trop longue : raccourcissez la demande'); return r.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      } catch (e) { if (e instanceof Anthropic.AuthenticationError) throw new Error('Clé IA refusée : vérifiez Paramètres'); if (e instanceof Anthropic.RateLimitError) throw new Error('Limite d’usage de l’IA atteinte, réessayez plus tard'); if (e instanceof Anthropic.APIConnectionError) throw new Error('Service IA injoignable'); throw e; }
    } : null;
    // Les appels lents ne bloquent pas les autres utilisateurs.
    for (const k of ['mail', 'whatsapp', 'ai']) if (env[k]) { const f = env[k]; env[k] = (...a) => store.outside(() => f(...a)); }
  };
  env.settingsChanged = refresh;
  env.status = () => ({ mail: !!env.mail, whatsapp: !!env.whatsapp, ai: !!env.ai, publish: true, imap: !!cfg().imap?.host });

  const publish = async ({ content: c, account: a, file }) => {
    if (!a?.token || !a.externalId) throw new Error('Compte non connecté : ajoutez l’identifiant et le jeton du compte'); const text = c.caption || ''; const id = encodeURIComponent(a.externalId); if (!['Image', 'Texte'].includes(c.format)) throw new Error(`Le format « ${c.format} » n’est pas encore publié automatiquement : passez ce compte en publication manuelle`);
    if (c.format === 'Image' && !file) throw new Error('Ajoutez un visuel'); const pic = c.format === 'Image' ? file : null;
    if (c.channel === 'Facebook') { if (pic) { const f = new FormData(); f.set('message', text); f.set('source', new Blob([await store.readFile(pic.id)], { type: pic.mime }), pic.name); const { j } = await call(`${GRAPH}/${id}/photos`, { method: 'POST', headers: { authorization: `Bearer ${a.token}` }, body: f }, true); return { id: j.post_id || j.id, link: `https://www.facebook.com/${j.post_id || j.id}` }; } const { j } = await post(`${GRAPH}/${id}/feed`, { message: text }, a.token, true); return { id: j.id, link: `https://www.facebook.com/${j.id}` }; }
    if (c.channel === 'Instagram') {
      if (!pic) throw new Error('Instagram exige un visuel'); if (pic.mime !== 'image/jpeg') throw new Error('Instagram exige une image JPEG'); const { j } = await post(`${GRAPH}/${id}/media`, { image_url: await env.publicFile(pic), caption: text }, a.token); const h = { headers: { authorization: `Bearer ${a.token}` } };
      for (let i = 0; ; i++) { const s = (await call(`${GRAPH}/${j.id}?fields=status_code`, h)).j.status_code; if (s === 'FINISHED') break; if (s === 'ERROR' || s === 'EXPIRED') throw new Error('Instagram n’a pas accepté l’image'); if (i > 20) throw new Error('Instagram met trop de temps à préparer l’image'); await wait(3000); }
      const pub = (await post(`${GRAPH}/${id}/media_publish`, { creation_id: j.id }, a.token, true)).j; let link = null; try { link = (await call(`${GRAPH}/${pub.id}?fields=permalink`, h)).j.permalink; } catch { /* le post est en ligne, seul le lien manque */ } return { id: pub.id, link };
    }
    if (c.channel === 'LinkedIn') {
      const h = { authorization: `Bearer ${a.token}`, 'content-type': 'application/json', 'LinkedIn-Version': LINKEDIN_VERSION, 'X-Restli-Protocol-Version': '2.0.0' }; const author = a.externalId.startsWith('urn:') ? a.externalId : `urn:li:organization:${a.externalId}`; let media;
      if (pic) { const { j } = await call('https://api.linkedin.com/rest/images?action=initializeUpload', { method: 'POST', headers: h, body: JSON.stringify({ initializeUploadRequest: { owner: author } }) }); await call(j.value.uploadUrl, { method: 'PUT', headers: { authorization: h.authorization, 'content-type': pic.mime }, body: await store.readFile(pic.id) }); media = { id: j.value.image, altText: c.theme }; }
      const { headers } = await call('https://api.linkedin.com/rest/posts', { method: 'POST', headers: h, body: JSON.stringify({ author, commentary: text.replace(/[\\|{}@[\]()<>#*_~]/g, '\\$&'), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, ...(media ? { content: { media } } : {}), lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false }) }, true); const urn = headers.get('x-restli-id'); return { id: urn, link: urn ? `https://www.linkedin.com/feed/update/${urn}` : null };
    }
    throw new Error(`${c.channel} se publie à la main pour l’instant`);
  };

  env.publish = (x) => store.outside(() => publish(x));

  const receive = (match, m) => { const A = app(); const c = A.db.clients.find(match) || A.db.clients.find((x) => x.id === A.db.contacts.find(match)?.clientId); if (!c || A.db.messages.some((x) => x.extId === m.extId)) return; A.tx(() => { A.add('messages', { clientId: c.id, text: m.text.slice(0, 20000), author: m.author, userId: null, fromClient: true, internal: false, fileIds: [], at: m.at, via: m.via, extId: m.extId }); A.notify(A.bosses(), `Réponse de ${c.name} par ${m.via}`, 'messages', { clientId: c.id }); }); };
  const digits = (s) => String(s || '').replace(/\D/g, '');

  // Boîte de réception : seuls les messages des clients et contacts connus entrent dans le dossier.
  let busy = false;
  const pollMail = async () => {
    const i = cfg().imap || {}; if (!i.host || busy) return; busy = true; const cl = new ImapFlow({ host: i.host, port: Number(i.port) || 993, secure: Number(i.port || 993) === 993, auth: { user: i.user, pass: i.pass }, logger: false, connectionTimeout: 15000 }); cl.on('error', () => {});
    try { await cl.connect(); const lock = await cl.getMailboxLock('INBOX', { readOnly: true }); try { const st = cfg().mailState || {}, v = String(cl.mailbox.uidValidity); const got = []; let last = st.v === v ? st.last : cl.mailbox.uidNext - 1; if (cl.mailbox.uidNext - 1 > last) for await (const m of cl.fetch(`${last + 1}:*`, { uid: true, source: { maxLength: 5e6 } }, { uid: true })) { if (m.uid <= last) continue; const p = await simpleParser(m.source); const from = p.from?.value?.[0]?.address?.toLowerCase(); if (from) got.push([(x) => x.email?.toLowerCase() === from, { text: `${p.subject || '(sans objet)'}\n\n${p.text || ''}`, author: p.from.value[0].name || from, at: (p.date || new Date()).toISOString(), via: 'email', extId: p.messageId || `${v}-${m.uid}` }]); last = m.uid; } if (st.v !== v || st.last !== last) await store.section(async () => { for (const g of got) receive(...g); app().tx(() => app().set('settings', 'main', { mailState: { v, last } })); }); } finally { lock.release(); } await cl.logout(); } catch (e) { console.error('Lecture de la boîte e-mail impossible :', e.message); cl.close(); } finally { busy = false; }
  };
  const webhook = (raw, sig) => {
    const w = cfg().whatsapp || {}; if (!w.appSecret || !sig) return false; const want = Buffer.from('sha256=' + createHmac('sha256', w.appSecret).update(raw).digest('hex')), got = Buffer.from(sig); if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
    for (const e of JSON.parse(raw).entry || []) for (const ch of e.changes || []) { for (const s of ch.value?.statuses || []) { const r = app().db.reminders.find((x) => x.extId === s.id); if (r && s.status === 'failed') app().tx(() => { app().set('reminders', r.id, { status: 'echec', error: s.errors?.[0]?.title || 'Non remis' }); app().notify(app().bosses(), `WhatsApp non remis : ${r.number}`, 'relances'); }); }
      for (const m of ch.value?.messages || []) receive((x) => digits(x.whatsapp || x.phone) === digits(m.from), { text: m.text?.body || `[${m.type}]`, author: ch.value.contacts?.[0]?.profile?.name || m.from, at: new Date(+m.timestamp * 1000).toISOString(), via: 'whatsapp', extId: m.id }); } return true;
  };
  return { refresh, pollMail, webhook };
}
