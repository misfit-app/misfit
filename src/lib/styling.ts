export const CATEGORIES = ['top', 'bottom', 'shoe', 'accessory', 'standalone'] as const;
export type Category = typeof CATEGORIES[number];
export type Garment = {
  id: string; name: string; category: Category; silhouette: string; image?: string;
  colour: string; pattern: string; texture: string; fit: string; layering: string;
  proportion: string; footwear: string; accessory: string; styling: string; detail: string;
  [key: string]: unknown;
};
export type ManualLook = { id: string; garmentIds: string[]; analysis: string; reasons: string[]; date: string; status: 'saved' | 'discarded' };
export type StyleProfile = { name: string; references: number[]; customReferences: string[]; targets: Record<Category, number>; looks: ManualLook[]; attributes: Record<string, string>; completed: boolean };
// Editable starter settings, not universal wardrobe-health claims.
export const STARTER_TARGETS: Record<Category, number> = { top: 30, bottom: 25, shoe: 15, accessory: 10, standalone: 10 };
export const EMPTY_PROFILE: StyleProfile = { name: '', references: [], customReferences: [], targets: STARTER_TARGETS, looks: [], attributes: { colour: 'neutral tones', fit: 'relaxed', texture: 'mixed', styling: 'everyday' }, completed: false };
export function canFinishReferences(count: number) { return count >= 15 && count <= 20; }
export function referenceAttributes(preferred: number[]): Record<string, string> {
  const colourful = preferred.filter(i => [3, 5, 9, 10, 14, 17].includes(i)).length;
  const tailored = preferred.filter(i => [0, 7, 8, 10, 12, 17, 18].includes(i)).length;
  const linen = preferred.filter(i => [1, 5, 6, 8, 14].includes(i)).length;
  return { colour: colourful > preferred.length / 3 ? 'expressive colour' : 'neutral tones', fit: tailored > preferred.length / 2 ? 'tailored' : 'relaxed', texture: linen > preferred.length / 3 ? 'natural fabrics' : 'mixed textures', styling: tailored > preferred.length / 2 ? 'polished everyday' : 'easy everyday' };
}
export function normalizeGarment(raw: Record<string, unknown>): Garment {
  const kind = String(raw.silhouette || raw.garmentType || raw.category || 'shirt').toLowerCase();
  let category: Category = 'top';
  if (/bottom|pant|trouser|jean|skirt|short/.test(kind)) category = 'bottom';
  else if (/shoe|sneaker|boot|sandal|heel/.test(kind)) category = 'shoe';
  else if (/accessor|bag|scarf|jewel|belt|hat/.test(kind)) category = 'accessory';
  else if (/dress|jumpsuit|standalone/.test(kind)) category = 'standalone';
  if (CATEGORIES.includes(raw.category as Category)) category = raw.category as Category;
  return { ...raw, id: String(raw.id || ''), name: String(raw.name || raw.garmentType || raw.category || 'My garment'), category, silhouette: kind,
    image: typeof raw.image === 'string' ? raw.image : typeof raw.sourceThumb === 'string' ? raw.sourceThumb : typeof raw.thumb === 'string' ? raw.thumb : undefined,
    colour: String(raw.colour || 'cream'), pattern: String(raw.pattern || 'solid'), texture: String(raw.texture || 'cotton'), fit: String(raw.fit || 'regular'),
    layering: String(raw.layering || (/blazer|jacket|coat|cardigan/.test(kind) ? 'outer layer' : 'base layer')),
    proportion: String(raw.proportion || 'balanced'), footwear: String(raw.footwear || 'not applicable'), accessory: String(raw.accessory || 'not applicable'), styling: String(raw.styling || 'everyday'), detail: String(raw.detail || 'clean finish') };
}
export function organization(items: Garment[], targets: Record<Category, number>) {
  const total = items.length;
  const rows = CATEGORIES.map(category => {
    const count = items.filter(x => x.category === category).length;
    const percentage = total ? count / total * 100 : 0;
    return { category, count, percentage, target: targets[category], gap: total > 0 && percentage < targets[category] };
  });
  const used = items.filter(x => Number(x.usageCount || 0) > 0).length;
  return { rows, usedPercentage: total ? Math.round(used / total * 100) : 0, coverage: total ? Math.round(rows.filter(x => !x.gap).length / CATEGORIES.length * 100) : 0 };
}
export function withUsage(items: Garment[], looks: ManualLook[]): Garment[] {
  return items.map(item => ({ ...item, usageCount: looks.filter(l => l.status === 'saved' && l.garmentIds.includes(item.id)).length }));
}
export function analyzeLook(items: Garment[], pt = false) {
  if (items.length < 2) return { analysis: pt ? 'Escolha pelo menos duas peças.' : 'Choose at least two pieces.', reasons: [] };
  const colours = new Set(items.map(x => x.colour.toLowerCase()));
  const texture = new Set(items.map(x => x.texture));
  const top = items.some(x => x.category === 'top');
  const bottom = items.some(x => x.category === 'bottom');
  const complete = (top && bottom) || items.some(x => x.category === 'standalone');
  const allWide = items.filter(x => x.category === 'top' || x.category === 'bottom').length >= 2 && items.filter(x => x.category === 'top' || x.category === 'bottom').every(x => x.fit === 'oversized' || x.proportion === 'wide');
  const reasons = [colours.size <= 2 ? (pt ? 'Paleta coesa' : 'Cohesive palette') : (pt ? 'Contraste de cor' : 'Colour contrast'), texture.size > 1 ? (pt ? 'Texturas em diálogo' : 'Texture contrast') : (pt ? 'Textura consistente' : 'Consistent texture'), !complete ? (pt ? 'Falta uma base' : 'Needs a base piece') : allWide ? (pt ? 'Volume amplo' : 'Generous proportions') : (pt ? 'Silhueta completa' : 'Complete silhouette')];
  const analysis = pt
    ? `${colours.size <= 2 ? 'As cores criam uma combinação coesa' : 'As cores criam contraste; deixe uma delas ser o destaque'}. ${complete ? 'A base está pronta' : 'Adicione uma parte de cima e de baixo, ou um vestido'}, ${texture.size > 1 ? 'com texturas que dão profundidade ao look.' : 'com uma textura consistente para um resultado limpo.'}`
    : `${colours.size <= 2 ? 'Your colours make a considered, cohesive pairing' : 'Your colours create contrast; let one take the lead'}. ${complete ? 'The silhouette has a complete foundation' : 'Add a top and bottom, or a dress, to complete the foundation'}, ${texture.size > 1 ? 'with contrasting textures adding depth.' : 'with consistent textures keeping it clean.'}`;
  return { analysis: allWide ? analysis + (pt ? ' Um detalhe marcado na cintura pode equilibrar o volume.' : ' A defined waist detail could balance the generous volume.') : analysis, reasons };
}