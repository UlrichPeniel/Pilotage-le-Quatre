// Envoi des posts vers chaque réseau. Les contrôles de format ont déjà eu lieu (core/rules.js).
import { isVideo } from '../core/rules.js';
import { GRAPH, LINKEDIN_VERSION, call, post, wait } from './http.js';

const TIKTOK = 'https://open.tiktokapis.com/v2/post/publish', X = 'https://api.x.com/2', YT = 'https://www.googleapis.com/upload/youtube/v3/videos';
const LONG = 24e4; // envoi d'une vidéo
const uncertain = (m) => Object.assign(new Error(m), { uncertain: true });
// Interroge un service jusqu'à ce que ready() renvoie une valeur.
async function until(ready, { every = 5000, tries = 40, late }) { for (let i = 0; i < tries; i++) { const v = await ready(); if (v) return v; await wait(every); } throw late; }

export function publisher({ read, publicFile, ownFile, pause = 1 }) {
  const poll = (fn, late, every = 5000, tries = 40) => until(fn, { every: every * pause, tries, late });
  const bearer = (t) => ({ authorization: `Bearer ${t}` });

  const facebook = async ({ c, a, id, text, files }) => {
    const h = bearer(a.token), page = `${GRAPH}/${id}`; const link = (x) => `https://www.facebook.com/${x}`;
    const photo = async (f, fields, final) => { const d = new FormData(); for (const [k, v] of Object.entries(fields)) d.set(k, v); d.set('source', new Blob([await read(f.id)], { type: f.mime }), f.name); return (await call(`${page}/photos`, { method: 'POST', headers: h, body: d }, final, 12e4)).j; };
    if (c.format === 'Texte') { const { j } = await post(`${page}/feed`, { message: text }, a.token, true); return { id: j.id, link: link(j.id) }; }
    if (c.format === 'Image') { const j = await photo(files[0], { message: text }, true); return { id: j.post_id || j.id, link: link(j.post_id || j.id) }; }
    if (c.format === 'Carrousel') { const ids = []; for (const f of files) ids.push((await photo(f, { published: 'false' })).id); const { j } = await post(`${page}/feed`, { message: text, attached_media: ids.map((media_fbid) => ({ media_fbid })) }, a.token, true); return { id: j.id, link: link(j.id) }; }
    if (c.format === 'Vidéo') { const { j } = await call(`${page}/videos`, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ file_url: await publicFile(files[0]), description: text }) }, true, LONG); return { id: j.id, link: link(j.id) }; }
    if (!isVideo(files[0])) { const p = await photo(files[0], { published: 'false' }); const { j } = await post(`${page}/photo_stories`, { photo_id: p.id }, a.token, true); return { id: j.post_id, link: null }; }
    const s = (await post(`${page}/video_stories`, { upload_phase: 'start' }, a.token)).j; await call(s.upload_url, { method: 'POST', headers: { authorization: `OAuth ${a.token}`, file_url: await publicFile(files[0]) } }, false, LONG);
    await poll(async () => { const st = (await call(`${GRAPH}/${s.video_id}?fields=status`, { headers: h })).j.status || {}; if (st.video_status === 'error' || st.uploading_phase?.status === 'error') throw new Error('Facebook n’a pas accepté la vidéo'); return !st.uploading_phase || st.uploading_phase.status === 'complete'; }, new Error('Facebook met trop de temps à recevoir la vidéo'));
    const { j } = await post(`${page}/video_stories`, { upload_phase: 'finish', video_id: s.video_id, ...(c.options?.ai ? { is_ai_generated: true } : {}) }, a.token, true); return { id: j.post_id, link: null };
  };

  const instagram = async ({ c, a, id, text, files }) => {
    const h = { headers: bearer(a.token) };
    const box = async (body) => { const { j } = await post(`${GRAPH}/${id}/media`, body, a.token); await poll(async () => { const s = (await call(`${GRAPH}/${j.id}?fields=status_code`, h)).j.status_code; if (s === 'ERROR' || s === 'EXPIRED') throw new Error('Instagram n’a pas accepté le fichier : vérifiez son format, sa durée et ses proportions'); return s === 'FINISHED'; }, new Error('Instagram met trop de temps à préparer le post')); return j.id; };
    const src = async (f) => (isVideo(f) ? { video_url: await publicFile(f) } : { image_url: await publicFile(f) }); let creation;
    if (c.format === 'Carrousel') { const kids = []; for (const f of files) kids.push(await box({ ...(await src(f)), ...(isVideo(f) ? { media_type: 'VIDEO' } : {}), is_carousel_item: true })); creation = await box({ media_type: 'CAROUSEL', children: kids.join(','), caption: text }); }
    else creation = await box({ ...(await src(files[0])), ...(c.format === 'Story' ? { media_type: 'STORIES' } : { ...(isVideo(files[0]) ? { media_type: 'REELS' } : {}), caption: text }) });
    const p = (await post(`${GRAPH}/${id}/media_publish`, { creation_id: creation }, a.token, true)).j; let link = null; try { link = (await call(`${GRAPH}/${p.id}?fields=permalink`, h)).j.permalink || null; } catch { /* le post est en ligne, seul le lien manque */ } return { id: p.id, link };
  };

  const linkedin = async ({ c, a, text, files }) => {
    const REST = 'https://api.linkedin.com/rest', h = { ...bearer(a.token), 'content-type': 'application/json', 'LinkedIn-Version': LINKEDIN_VERSION, 'X-Restli-Protocol-Version': '2.0.0' }; const owner = a.externalId.startsWith('urn:') ? a.externalId : `urn:li:organization:${a.externalId}`;
    const image = async (f) => { const { j } = await call(`${REST}/images?action=initializeUpload`, { method: 'POST', headers: h, body: JSON.stringify({ initializeUploadRequest: { owner } }) }); await call(j.value.uploadUrl, { method: 'PUT', headers: { ...bearer(a.token), 'content-type': f.mime }, body: await read(f.id) }, false, 12e4); return j.value.image; };
    const video = async (f) => {
      const raw = await read(f.id); const v = (await call(`${REST}/videos?action=initializeUpload`, { method: 'POST', headers: h, body: JSON.stringify({ initializeUploadRequest: { owner, fileSizeBytes: raw.length, uploadCaptions: false, uploadThumbnail: false } }) })).j.value; const parts = [];
      for (const p of v.uploadInstructions) { const { headers } = await call(p.uploadUrl, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: raw.subarray(p.firstByte, p.lastByte + 1) }, false, 12e4); parts.push(headers.get('etag')); }
      await call(`${REST}/videos?action=finalizeUpload`, { method: 'POST', headers: h, body: JSON.stringify({ finalizeUploadRequest: { video: v.video, uploadToken: v.uploadToken || '', uploadedPartIds: parts } }) });
      await poll(async () => { const s = (await call(`${REST}/videos/${encodeURIComponent(v.video)}`, { headers: h })).j.status; if (s === 'PROCESSING_FAILED') throw new Error('LinkedIn n’a pas accepté la vidéo'); return s === 'AVAILABLE'; }, new Error('LinkedIn met trop de temps à préparer la vidéo')); return v.video;
    };
    let content; if (c.format === 'Vidéo') content = { media: { id: await video(files[0]), title: c.theme } }; else if (c.format === 'Carrousel') { const images = []; for (const f of files) images.push({ id: await image(f), altText: c.theme }); content = { multiImage: { images } }; } else if (c.format === 'Image') content = { media: { id: await image(files[0]), altText: c.theme } };
    const { headers } = await call(`${REST}/posts`, { method: 'POST', headers: h, body: JSON.stringify({ author: owner, commentary: text.replace(/[\\|{}@[\]()<>#*_~]/g, '\\$&'), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, ...(content ? { content } : {}), lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false }) }, true);
    const urn = headers.get('x-restli-id'); return { id: urn, link: urn ? `https://www.linkedin.com/feed/update/${urn}` : null };
  };

  const tiktok = async ({ c, a, text, files }) => {
    const o = c.options || {}; const base = { privacy_level: o.privacy, disable_comment: !o.comment, brand_organic_toggle: !!(o.commercial && o.ownBrand), brand_content_toggle: !!(o.commercial && o.branded) }; let j;
    if (isVideo(files[0])) {
      const raw = await read(files[0].id), size = raw.length, part = size <= 64e6 ? size : 32e6, n = Math.max(1, Math.floor(size / part));
      j = (await post(`${TIKTOK}/video/init/`, { post_info: { ...base, title: text, disable_duet: !o.duet, disable_stitch: !o.stitch, is_aigc: !!o.ai }, source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: part, total_chunk_count: n } }, a.token)).j;
      for (let i = 0; i < n; i++) { const from = i * part, to = i === n - 1 ? size : from + part; await call(j.data.upload_url, { method: 'PUT', headers: { 'content-type': files[0].mime, 'content-range': `bytes ${from}-${to - 1}/${size}` }, body: raw.subarray(from, to) }, i === n - 1, LONG); }
    } else { const images = []; for (const f of files) images.push(await ownFile(f)); j = (await post(`${TIKTOK}/content/init/`, { media_type: 'PHOTO', post_mode: 'DIRECT_POST', post_info: { ...base, title: c.theme.slice(0, 90), description: text }, source_info: { source: 'PULL_FROM_URL', photo_images: images, photo_cover_index: 0 } }, a.token, true)).j; }
    const pid = j.data.publish_id; const s = await poll(async () => { let d; try { d = (await post(`${TIKTOK}/status/fetch/`, { publish_id: pid }, a.token)).j.data; } catch (e) { throw uncertain(`TikTok a reçu le post, mais son état est inconnu : ${e.message}`); } if (d.status === 'FAILED') throw new Error(`TikTok a refusé le post (${d.fail_reason || 'sans motif'})`); return d.status === 'PUBLISH_COMPLETE' && d; }, uncertain('TikTok traite encore le post : vérifiez sur le compte avant de relancer'));
    const post_id = s.publicaly_available_post_id?.[0]; return { id: String(post_id || pid), link: null };
  };

  const twitter = async ({ c, a, text, files }) => {
    const ids = [];
    for (const f of files) {
      const raw = await read(f.id), v = isVideo(f); const { id } = (await post(`${X}/media/upload/initialize`, { media_type: f.mime, total_bytes: raw.length, media_category: v ? 'tweet_video' : 'tweet_image' }, a.token)).j.data;
      for (let i = 0; i * 4e6 < raw.length; i++) { const d = new FormData(); d.set('segment_index', String(i)); d.set('media', new Blob([raw.subarray(i * 4e6, (i + 1) * 4e6)])); await call(`${X}/media/upload/${id}/append`, { method: 'POST', headers: bearer(a.token), body: d }, false, 12e4); }
      let p = (await call(`${X}/media/upload/${id}/finalize`, { method: 'POST', headers: bearer(a.token) })).j.data?.processing_info;
      for (let i = 0; p && p.state !== 'succeeded'; i++) { if (p.state === 'failed') throw new Error('X n’a pas accepté le fichier'); if (i > 40) throw new Error('X met trop de temps à préparer la vidéo'); await wait((p.check_after_secs || 3) * 1000 * pause); p = (await call(`${X}/media/upload?command=STATUS&media_id=${id}`, { headers: bearer(a.token) })).j.data?.processing_info; } ids.push(id);
    }
    const { j } = await post(`${X}/tweets`, { ...(text ? { text } : {}), ...(ids.length ? { media: { media_ids: ids } } : {}) }, a.token, true); return { id: j.data.id, link: `https://x.com/i/web/status/${j.data.id}` };
  };

  const youtube = async ({ c, a, text, files }) => {
    const o = c.options, f = files[0], raw = await read(f.id); const { headers } = await call(`${YT}?uploadType=resumable&part=snippet,status`, { method: 'POST', headers: { ...bearer(a.token), 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(raw.length), 'x-upload-content-type': f.mime }, body: JSON.stringify({ snippet: { title: o.title, description: text, categoryId: '22' }, status: { privacyStatus: o.privacy, selfDeclaredMadeForKids: !!o.kids, containsSyntheticMedia: !!o.ai } }) });
    const to = headers.get('location'); if (!to) throw new Error('YouTube n’a pas ouvert l’envoi'); const { j } = await call(to, { method: 'PUT', headers: { 'content-type': f.mime }, body: raw }, true, LONG); return { id: j.id, link: `https://www.youtube.com/watch?v=${j.id}` };
  };

  const by = { Facebook: facebook, Instagram: instagram, LinkedIn: linkedin, TikTok: tiktok, X: twitter, YouTube: youtube };
  return async ({ content: c, account: a, files }) => {
    if (!by[c.channel]) throw new Error(`${c.channel} se publie à la main`); if (!a?.token) throw new Error('Compte non connecté : reliez-le dans Paramètres, Comptes sociaux'); if (['Facebook', 'Instagram', 'LinkedIn'].includes(c.channel) && !a.externalId) throw new Error('Identifiant de la page ou du compte manquant');
    return by[c.channel]({ c, a, id: encodeURIComponent(a.externalId || ''), text: c.caption || '', files });
  };
}
export const creatorInfo = async (token) => { const d = (await post(`${TIKTOK}/creator_info/query/`, {}, token)).j.data; return { name: d.creator_nickname, user: d.creator_username, privacy: d.privacy_level_options || [], comment: !d.comment_disabled, duet: !d.duet_disabled, stitch: !d.stitch_disabled, max: d.max_video_post_duration_sec || null }; };
