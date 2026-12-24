// Règles de publication par réseau : formats possibles, fichiers acceptés, réglages obligatoires.
// Le même contrôle sert dans l'écran, à la programmation et juste avant l'envoi.
const JPG = ['image/jpeg'], IMG = ['image/jpeg', 'image/png'], MP4 = ['video/mp4', 'video/quicktime'];
const Mo = 1e6;
export const mediaOf = (c) => [c.visualFileId, ...(c.format === 'Carrousel' ? c.mediaIds || [] : [])].filter(Boolean);
export const isVideo = (f) => !!f?.mime?.startsWith('video/');

// n : nombre de fichiers. img et vid : types acceptés. max : poids par image puis par vidéo.
export const NETWORKS = {
  Instagram: { text: 2200, f: { Image: { n: [1, 1], img: JPG }, Carrousel: { n: [2, 10], img: JPG, vid: MP4 }, Story: { n: [1, 1], img: JPG, vid: MP4 }, 'Vidéo': { n: [1, 1], vid: MP4 } }, max: [8 * Mo, 300 * Mo] },
  Facebook: { text: 63206, f: { Texte: { n: [0, 0] }, Image: { n: [1, 1], img: IMG }, Carrousel: { n: [2, 10], img: IMG }, Story: { n: [1, 1], img: IMG, vid: MP4 }, 'Vidéo': { n: [1, 1], vid: MP4 } }, max: [4 * Mo, 500 * Mo] },
  LinkedIn: { text: 3000, f: { Texte: { n: [0, 0] }, Image: { n: [1, 1], img: IMG }, Carrousel: { n: [2, 20], img: IMG }, 'Vidéo': { n: [1, 1], vid: ['video/mp4'] } }, max: [8 * Mo, 500 * Mo] },
  TikTok: { text: 2200, oauth: 'tiktok', f: { Image: { n: [1, 1], img: ['image/jpeg', 'image/webp'] }, Carrousel: { n: [2, 35], img: ['image/jpeg', 'image/webp'] }, 'Vidéo': { n: [1, 1], vid: [...MP4, 'video/webm'] } }, max: [4 * Mo, 500 * Mo] },
  X: { text: 280, oauth: 'x', f: { Texte: { n: [0, 0] }, Image: { n: [1, 1], img: [...IMG, 'image/webp'] }, Carrousel: { n: [2, 4], img: [...IMG, 'image/webp'] }, 'Vidéo': { n: [1, 1], vid: MP4 } }, max: [5 * Mo, 500 * Mo] },
  YouTube: { text: 5000, oauth: 'youtube', f: { 'Vidéo': { n: [1, 1], vid: [...MP4, 'video/webm'] } }, max: [0, 500 * Mo] },
};
export const TIKTOK_PRIVACY = { PUBLIC_TO_EVERYONE: 'Tout le monde', MUTUAL_FOLLOW_FRIENDS: 'Amis', FOLLOWER_OF_CREATOR: 'Abonnés', SELF_ONLY: 'Moi uniquement' };
export const YOUTUBE_PRIVACY = { public: 'Publique', unlisted: 'Non répertoriée', private: 'Privée' };

// X compte 23 caractères par lien et 2 par émoji ou idéogramme.
export const textLength = (channel, t) => { const s = String(t || ''); if (channel !== 'X') return [...s].length; const u = s.replace(/https?:\/\/\S+/g, 'x'.repeat(23)); return [...new Intl.Segmenter('fr').segment(u)].reduce((n, { segment: g }) => n + (/\p{Extended_Pictographic}|[\u1100-\uffff]/u.test(g) && !/[\u2010-\u201f\u2032-\u2037]/.test(g) ? 2 : [...g].length), 0); };

const names = { 'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WebP', 'video/mp4': 'MP4', 'video/quicktime': 'MOV', 'video/webm': 'WebM' };
const size = (n) => `${Math.floor(n / Mo)} Mo`;
// Renvoie la liste de ce qui empêche la publication automatique. Vide : tout est prêt.
export function checkPost(c, files) {
  const net = NETWORKS[c.channel]; if (!net) return [`${c.channel} se publie à la main`];
  const r = net.f[c.format]; if (!r) return [`${c.channel} n’accepte pas le format « ${c.format} » en automatique. Formats possibles : ${Object.keys(net.f).join(', ')}`];
  const out = [], o = c.options || {}, list = files.filter(Boolean), [min, max] = r.n;
  if (files.length !== list.length) out.push('Un fichier a disparu : joignez-le de nouveau');
  if (list.length < min) out.push(max === 1 ? (r.img && r.vid ? 'Ajoutez une image ou une vidéo' : r.vid ? 'Ajoutez une vidéo' : 'Ajoutez un visuel') : `Ajoutez au moins ${min} médias`);
  if (max && list.length > max) out.push(`${c.channel} accepte ${max} médias au maximum`);
  if (max) for (const f of list) {
    const v = isVideo(f), ok = v ? r.vid : r.img, lim = net.max[v ? 1 : 0];
    if (!ok) out.push(v ? 'Ce format attend des images, pas une vidéo' : 'Ce format attend une vidéo'); else if (!ok.includes(f.mime)) out.push(`« ${f.name} » : ${c.channel} attend ${ok.map((m) => names[m]).join(' ou ')}`);
    else if (f.size > lim) out.push(`« ${f.name} » dépasse ${size(lim)}`);
  }
  const n = textLength(c.channel, c.caption); if (n > net.text) out.push(`Légende trop longue pour ${c.channel} : ${n} caractères sur ${net.text}`); if (c.format === 'Texte' && !n) out.push('Écrivez le texte du post');
  if (c.channel === 'TikTok') { if (!TIKTOK_PRIVACY[o.privacy]) out.push('Choisissez qui peut voir le post TikTok'); if (o.commercial && !o.ownBrand && !o.branded) out.push('Précisez si le post promeut la marque ou un partenaire'); if (o.commercial && o.branded && o.privacy === 'SELF_ONLY') out.push('TikTok refuse un contenu de partenariat visible par vous seul'); }
  if (c.channel === 'YouTube') { if (!String(o.title || '').trim()) out.push('Donnez un titre à la vidéo YouTube'); else if ([...o.title].length > 100) out.push('Le titre YouTube est limité à 100 caractères'); if (/[<>]/.test((o.title || '') + (c.caption || ''))) out.push('YouTube refuse les signes < et >'); if (!YOUTUBE_PRIVACY[o.privacy]) out.push('Choisissez la visibilité de la vidéo YouTube'); if (o.kids == null) out.push('Indiquez si la vidéo YouTube est destinée aux enfants'); }
  return [...new Set(out)];
}
const OPT = { privacy: 's', title: 's', kids: 'b', comment: 'b', duet: 'b', stitch: 'b', commercial: 'b', ownBrand: 'b', branded: 'b', ai: 'b' };
export const cleanOptions = (o) => Object.fromEntries(Object.entries(OPT).filter(([k]) => o?.[k] != null && o[k] !== '').map(([k, t]) => [k, t === 'b' ? !!o[k] : String(o[k]).slice(0, 200)]));
