// Modèles de visuels : zones placées en pourcentage du format, dessinées dans l'ordre.
export const SIZES = { carre: { l: 'Carré 1080 × 1080', w: 1080, h: 1080, r: '1:1' }, portrait: { l: 'Portrait 1080 × 1350', w: 1080, h: 1350, r: '4:5' }, story: { l: 'Story 1080 × 1920', w: 1080, h: 1920, r: '9:16' }, paysage: { l: 'Paysage 1200 × 675', w: 1200, h: 675, r: '16:9' } };
export const sizeFor = (format) => (format === 'Story' || format === 'Vidéo' ? 'story' : 'portrait');
export const ZONES = { photo: 'Photo', forme: 'Forme', titre: 'Titre', texte: 'Texte', logo: 'Logo' };
export const COLORS = { c1: 'Couleur principale', c2: 'Couleur secondaire', c3: 'Couleur d’accent', sur1: 'Lisible sur la principale', sur2: 'Lisible sur la secondaire', blanc: 'Blanc', noir: 'Noir' };
export const SHAPES = { rect: 'Rectangle', cercle: 'Cercle', degrade: 'Dégradé vers le bas' };
const z = (type, x, y, w, h, o = {}) => ({ type, x, y, w, h, ...o });
// only : « photo » ou « sans », selon qu'une photo est fournie.
export const PRESETS = {
  photo: { name: 'Photo pleine page', bg: 'c1', zones: [z('photo', 0, 0, 100, 100), z('forme', 0, 40, 100, 60, { shape: 'degrade', color: 'noir', opacity: 80, only: 'photo' }), z('titre', 7, 60, 86, 22, { color: 'blanc', max: 11, valign: 'bas' }), z('texte', 7, 83.5, 58, 9, { color: 'blanc', max: 3.8 }), z('logo', 73, 84, 20, 9, { align: 'droite', tone: 'clair' })] },
  aplat: { name: 'Grand titre', bg: 'c1', zones: [z('photo', 0, 0, 100, 100), z('forme', 0, 0, 100, 100, { color: 'c1', opacity: 80, only: 'photo' }), z('forme', 58, -28, 68, 68, { shape: 'cercle', color: 'c2', only: 'sans' }), z('titre', 8, 26, 84, 46, { color: 'sur1', max: 14 }), z('texte', 8, 75, 60, 9, { color: 'sur1', max: 4 }), z('logo', 8, 87, 24, 7, { tone: 'clair' })] },
  bande: { name: 'Bandeau', bg: 'c1', zones: [z('photo', 0, 0, 100, 60), z('forme', 0, 0, 100, 60, { color: 'c2', only: 'sans' }), z('titre', 8, 64, 84, 18, { color: 'sur1', max: 9 }), z('texte', 8, 84, 56, 9, { color: 'sur1', max: 3.6 }), z('logo', 70, 85, 22, 8, { align: 'droite', tone: 'clair' })] },
  cadre: { name: 'Cadre', bg: 'c2', zones: [z('photo', 7, 7, 86, 56, { radius: 4 }), z('forme', 7, 7, 86, 56, { color: 'c1', radius: 4, only: 'sans' }), z('titre', 7, 67, 86, 15, { color: 'sur2', max: 8 }), z('texte', 7, 84, 56, 9, { color: 'sur2', max: 3.6 }), z('logo', 71, 85, 22, 8, { align: 'droite' })] },
};
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const one = (v, o, d) => (Object.hasOwn(o, v) ? v : d);
export const cleanZones = (l) => (Array.isArray(l) ? l : []).slice(0, 30).filter((x) => x && Object.hasOwn(ZONES, x.type)).map((x) => ({ type: x.type, x: num(x.x, -100, 200, 0), y: num(x.y, -100, 200, 0), w: num(x.w, 1, 300, 50), h: num(x.h, 1, 300, 20), color: one(x.color, COLORS, 'sur1'), opacity: num(x.opacity, 0, 100, 100), radius: num(x.radius, 0, 50, 0), shape: one(x.shape, SHAPES, 'rect'), max: num(x.max, 1, 40, 8), align: one(x.align, { gauche: 1, centre: 1, droite: 1 }, 'gauche'), valign: one(x.valign, { haut: 1, milieu: 1, bas: 1 }, 'milieu'), upper: !!x.upper, tone: one(x.tone, { fonce: 1, clair: 1 }, 'fonce'), only: one(x.only, { photo: 1, sans: 1 }, null) }));

const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const colorOf = (brand, k) => { const c1 = brand?.color1 || '#0d0d12', c2 = brand?.color2 || '#f4f4f6'; const on = (c) => (lum(c) > 0.35 ? '#0d0d12' : '#ffffff'); return { c1, c2, c3: brand?.color3 || c2, sur1: on(c1), sur2: on(c2), blanc: '#ffffff', noir: '#0d0d12' }[k] || c1; };

// Résumé de la direction artistique, commun aux textes et aux images.
export const styleText = (b) => [['Style visuel', b.style], ['Charte', b.guidelines], ['Ton', b.tone], ['Audience', b.audience], ['Couleurs', [b.color1, b.color2, b.color3].filter(Boolean).join(', ')], ['À éviter absolument', b.avoid]].filter(([, v]) => v).map(([k, v]) => `${k} : ${v}.`).join('\n');
export function imagePrompt({ brand, content, scene, refs, size, design }) {
  const t = design?.zones?.find((x) => x.type === 'titre'); const place = t && (t.y + t.h / 2 > 60 ? 'le bas' : t.y + t.h / 2 < 40 ? 'le haut' : 'le centre');
  return `Crée une photo ou une image de campagne pour la marque « ${brand.name} », destinée à ${content.channel}.\nScène à montrer : ${scene}\n\nDirection artistique à respecter :\n${styleText(brand) || 'sobre et soignée'}\n${refs ? 'Les images jointes sont des références de style de la marque : reprends leur lumière, leurs couleurs et leur ambiance, sans copier leur contenu.\n' : ''}\nCadrage ${SIZES[size].r}. ${place ? `Garde ${place} de l’image calme et peu chargé : un titre y sera posé ensuite.` : ''}\nRègle absolue : aucun texte, aucune lettre, aucun chiffre, aucun logo, aucun filigrane dans l’image.`;
}
