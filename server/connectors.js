// Services externes. Chacun n'est actif que si ses réglages sont remplis dans Paramètres.
import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import Anthropic from '@anthropic-ai/sdk';
import { AppError } from '../core/app.js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { NETWORKS } from '../core/rules.js';
import { GRAPH, post } from './http.js';
import { publisher, creatorInfo } from './publish.js';
import { gemini, canva } from './visuals.js';

export function connectors(env, app, store, auth) {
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
    const google = c.images?.key || process.env.GEMINI_API_KEY, read = (id) => store.readFile(id);
    // Un message d'erreur d'un service extérieur est montré tel quel à la personne.
    const say = async (fn) => { try { return await fn(); } catch (e) { throw e instanceof AppError ? e : new AppError(e.message); } };
    const keep = async ({ mime, raw }, name) => { const id = env.id(); await store.writeFile(id, raw, mime); return { id, name: `${name}.${mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'}`, mime, size: raw.length }; };
    env.image = google ? (x) => say(() => store.outside(async () => Promise.all((await gemini({ key: google, model: c.images?.model || undefined, read })(x)).map((f, i) => keep(f, `image-ia-${i + 1}`))))) : null;
    const cv = (fn) => say(async () => { const { token } = await auth.fresh('canva'); return store.outside(() => fn(canva({ token, read }))); });
    env.canva = c.canva?.token ? { templates: () => cv((x) => x.templates()), fields: (id) => cv((x) => x.fields(id)), fill: (p) => cv(async (x) => keep(await x.fill(p), 'visuel-canva')) } : null;
    // Les appels lents ne bloquent pas les autres utilisateurs.
    for (const k of ['mail', 'whatsapp', 'ai']) if (env[k]) { const f = env[k]; env[k] = (...a) => store.outside(() => f(...a)); }
  };
  env.settingsChanged = refresh;
  env.status = () => ({ mail: !!env.mail, whatsapp: !!env.whatsapp, ai: !!env.ai, image: !!env.image, canva: !!env.canva, publish: true, imap: !!cfg().imap?.host });

  const publish = publisher({ read: (id) => store.readFile(id), publicFile: (f) => env.publicFile(f), ownFile: (f) => env.ownFile(f) });
  // Le jeton est renouvelé avant de libérer la base ; l'envoi, plus long, se fait ensuite.
  const ready = async (a) => { const via = NETWORKS[a?.channel]?.oauth; return via && a.token ? auth.fresh(via, a.id) : a; };
  env.publish = async (x) => { const account = await ready(x.account); return store.outside(() => publish({ ...x, account })); };
  env.creator = async (a) => { const t = await ready(a); if (!t.token) throw new AppError('Reliez d’abord ce compte TikTok dans Paramètres'); return store.outside(() => creatorInfo(t.token).catch((e) => { throw new AppError(`TikTok : ${e.message}`); })); };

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
