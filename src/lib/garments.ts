import type { GarmentInfo, GarmentPoint, GarmentSpec, Product } from './types';
import { facets } from './shopFilter';
import { inr } from './format';

/*
 * Pure helpers for the garment pages on the Services page (components/GarmentInfo.tsx). No network, no React, so they are easy to test.
 */

/** The "Product" choice on the bulk / custom enquiry form that matches each category, so "Get a bulk quote" arrives with the garment filled in. */
const ENQUIRY_PRODUCT: Record<string, string> = {
  'round-neck': 'Round neck T-shirt', 'comfort-tees': 'Comfort tee', oversize: 'Oversize T-shirt', polos: 'Polo T-shirt', 'dryfit-polos': 'Dry-fit polo',
  active: 'Active T-shirt', 'tank-tops': 'Tank top', stringers: 'Stringer', sleeveless: 'Vest / sleeveless', hoodies: 'Hoodie', jackets: 'Jacket',
  shorts: 'Shorts', 'hybrid-shorts': 'Hybrid shorts', 'gym-shorts': 'Gym shorts', tracks: 'Track pants',
};
/** The form option for a category; for a category that has no match (one an admin added) its own name, which the form adds to its list. */
export const enquiryProductFor = (slug: string, name: string): string => ENQUIRY_PRODUCT[slug] ?? name;

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const points = (v: unknown): GarmentPoint[] => (Array.isArray(v) ? v.map((x) => ({ title: str((x as GarmentPoint)?.title), text: str((x as GarmentPoint)?.text) })).filter((x) => x.title || x.text) : []);
const specs = (v: unknown): GarmentSpec[] => (Array.isArray(v) ? v.map((x) => ({ label: str((x as GarmentSpec)?.label), value: str((x as GarmentSpec)?.value) })).filter((x) => x.label && x.value) : []);

/** A database row (or anything an admin typed) turned into a safe GarmentInfo: lists are lists, blanks are dropped, nothing can be undefined. */
export function cleanGarmentInfo(r: Record<string, unknown>): GarmentInfo {
  const price = Number(r.price_from);
  return {
    id: String(r.id ?? ''), category_id: String(r.category_id ?? ''), headline: str(r.headline) || null, intro: str(r.intro) || null, images: strList(r.images),
    price_from: Number.isFinite(price) && price > 0 ? price : null, specs: specs(r.specs), benefits: points(r.benefits), features: points(r.features),
    customisation: strList(r.customisation), use_cases: strList(r.use_cases), is_active: r.is_active !== false,
  };
}

/** What the page can say about a garment from its products alone (fabric, weight, sizes, colours, price), used when Admin has not written any specifications. */
export function derivedSpecs(products: Product[]): GarmentSpec[] {
  if (!products.length) return [];
  const fc = facets(products);
  const gsm = products.map((p) => p.gsm).filter((g): g is number => typeof g === 'number' && g > 0);
  const sleeves = [...new Set(products.map((p) => p.sleeve?.trim()).filter((x): x is string => !!x))];
  const rows: [string, string][] = [
    ['Fabric', fc.fabrics.join(', ')],
    ['GSM', gsm.length ? (Math.min(...gsm) === Math.max(...gsm) ? String(gsm[0]) : `${Math.min(...gsm)} to ${Math.max(...gsm)}`) : ''],
    ['Sleeve', sleeves.join(', ')],
    ['Sizes', fc.sizes.join(', ')],
    ['Colours', fc.colors.length ? String(fc.colors.length) : ''],
    ['Price from', fc.minPrice > 0 ? inr(fc.minPrice) : ''],
  ];
  return rows.filter(([, v]) => v).map(([label, value]) => ({ label, value }));
}

/** Benefits to show when Admin has written none: the highlight lines of the garment's products, without repeats, at most six. */
export function derivedBenefits(products: Product[]): GarmentPoint[] {
  const seen = new Set<string>(); const out: GarmentPoint[] = [];
  for (const p of products) for (const h of p.highlights ?? []) { const t = h.trim(); const k = t.toLowerCase(); if (t && !seen.has(k)) { seen.add(k); out.push({ title: t, text: '' }); } }
  return out.slice(0, 6);
}

/** The pictures of a garment, best source first: what Admin uploaded for it, then the category's tile picture, then its products' photos (at most five). */
export function garmentImages(info: GarmentInfo | null, categoryImage: string | null, products: Product[]): string[] {
  if (info?.images.length) return info.images;
  if (categoryImage) return [categoryImage];
  return products.map((p) => p.image_urls[0]).filter(Boolean).slice(0, 5);
}
