// Dessine un modèle de visuel : photo, formes, calque, puis texte exact et logo de la marque.
import { api } from './api.js';
import { colorOf, SIZES } from '../../core/designs.js';

const once = new Map(); const keep = (k, fn) => { if (!once.has(k)) { const p = fn(); p.catch(() => once.delete(k)); once.set(k, p); } return once.get(k); };
const picture = (blob) => new Promise((ok, no) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => ok(i); i.onerror = () => { URL.revokeObjectURL(u); no(new Error('Image illisible')); }; i.src = u; });
const load = (id) => (id ? keep(id, async () => picture(await api.blob(id))).catch(() => null) : Promise.resolve(null));
const font = (id) => (id ? keep(`f${id}`, async () => { const name = `lq-${id}`; const f = new FontFace(name, await (await api.blob(id)).arrayBuffer()); await f.load(); document.fonts.add(f); return `"${name}"`; }).catch(() => null) : Promise.resolve(null));

export async function draw(canvas, { design, brand, size, titre = '', texte = '', photoId, width }, alive = () => true) {
  const S = SIZES[design.size || size] || SIZES.portrait, w = S.w, h = S.h, k = (width || w) / w;
  await document.fonts?.load('900 80px "Figtree Variable"').catch(() => {});
  const [photo, over, dark, light, ft, fx] = await Promise.all([load(photoId), load(design.overlayId), load(brand?.logoFileId), load(brand?.logoLightId), font(brand?.fontTitleId), font(brand?.fontTextId)]); if (!alive()) return false;
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); const g = canvas.getContext('2d'); g.scale(k, k); const col = (c) => colorOf(brand, c); const m = Math.min(w, h);
  g.fillStyle = col(design.bg || 'c1'); g.fillRect(0, 0, w, h);
  const box = (z) => [z.x * w / 100, z.y * h / 100, z.w * w / 100, z.h * h / 100];
  const path = (z, [x, y, W, H]) => { g.beginPath(); if (z.shape === 'cercle') { const r = Math.min(W, H) / 2; g.arc(x + W / 2, y + H / 2, Math.max(r, W / 2), 0, 7); } else g.roundRect(x, y, W, H, (z.radius || 0) * m / 100); };
  const text = (z, t, family, weight, b) => {
    if (z.upper) t = t.toLocaleUpperCase('fr'); if (!t.trim()) return; const [x, y, W, H] = b; let s = (z.max || 8) * m / 100, lines; const lh = weight > 700 ? 1.06 : 1.25;
    const wrap = () => { g.font = `${weight} ${s}px ${family}`; const o = []; for (const part of t.split('\n')) { o.push(''); for (const word of part.split(/\s+/)) { const n = `${o.at(-1)} ${word}`.trim(); if (g.measureText(n).width > W && o.at(-1)) o.push(word); else o[o.length - 1] = n; } } return o; };
    for (lines = wrap(); s > 12 && (lines.length * s * lh > H || lines.some((l) => g.measureText(l).width > W)); lines = wrap()) s *= 0.96;
    g.fillStyle = col(z.color); g.textBaseline = 'middle'; g.textAlign = { centre: 'center', droite: 'right' }[z.align] || 'left'; const tx = z.align === 'centre' ? x + W / 2 : z.align === 'droite' ? x + W : x; const th = lines.length * s * lh, ty = z.valign === 'haut' ? y : z.valign === 'bas' ? y + H - th : y + (H - th) / 2; lines.forEach((l, i) => g.fillText(l, tx, ty + (i + 0.52) * s * lh));
  };
  const zones = (design.zones || []).filter((z) => !z.only || (z.only === 'photo') === !!photo); const behind = (z) => z.type === 'photo' || z.type === 'forme';
  for (const z of zones.filter(behind)) {
    const b = box(z), [x, y, W, H] = b; g.save(); g.globalAlpha = (z.opacity ?? 100) / 100;
    if (z.type === 'forme') { let f = col(z.color); if (z.shape === 'degrade') { const l = g.createLinearGradient(0, y, 0, y + H); l.addColorStop(0, `${f}00`); l.addColorStop(1, f); f = l; } path(z, b); g.fillStyle = f; g.fill(); }
    else if (photo) { path(z, b); g.clip(); const s = Math.max(W / photo.width, H / photo.height); g.drawImage(photo, x + (W - photo.width * s) / 2, y + (H - photo.height * s) / 2, photo.width * s, photo.height * s); }
    g.restore();
  }
  if (over) g.drawImage(over, 0, 0, w, h);
  for (const z of zones.filter((x) => !behind(x))) {
    const b = box(z), [x, y, W, H] = b; const base = '"Figtree Variable", Arial';
    if (z.type === 'titre') text(z, titre, ft ? `${ft}, ${base}` : base, ft ? 400 : 900, b); if (z.type === 'texte') text(z, texte, fx ? `${fx}, ${base}` : base, fx ? 400 : 500, b);
    if (z.type === 'logo') { const l = z.tone === 'clair' ? light || dark : dark || light; if (l) { const s = Math.min(W / l.width, H / l.height); g.drawImage(l, x + (W - l.width * s) * (z.align === 'droite' ? 1 : z.align === 'centre' ? 0.5 : 0), y + (H - l.height * s) / 2, l.width * s, l.height * s); } else text({ color: z.tone === 'clair' ? 'blanc' : 'noir', max: 4.2, align: z.align }, brand?.name || '', base, 700, b); }
  }
  return true;
}
const file = async (c, name) => { const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); if (!b) throw new Error('Création du visuel impossible'); return new File([b], `${name}-${Date.now()}.jpg`, { type: 'image/jpeg' }); };
export async function makeVisual(o) { const c = document.createElement('canvas'); await draw(c, o); return file(c, 'visuel'); }

// Les réseaux demandent du JPEG de poids raisonnable : toute autre image est convertie à l'ajout.
export async function toJpeg(f) {
  if (!f.type.startsWith('image/') || f.type === 'image/gif' || (f.type === 'image/jpeg' && f.size < 3.9e6)) return f;
  const i = await picture(f); const c = document.createElement('canvas'); let max = 2400, out; do { const s = Math.min(1, max / Math.max(i.width, i.height)); c.width = Math.round(i.width * s); c.height = Math.round(i.height * s); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); out = await file(c, 'visuel'); max *= 0.8; } while (out.size > 3.9e6 && max > 900); return new File([out], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}
