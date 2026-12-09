import { supabase } from './supabase';
import type { Banner, Category, GarmentInfo, Product, Review, SiteVideo } from './types';
import { cleanGarmentInfo } from './garments';

const PRODUCT_SELECT = '*, categories(name,slug,body_part), product_variants(*)';

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('*').eq('is_active', true).order('sort_order');
  if (error) throw error;
  return (data ?? []) as Category[];
}
export async function fetchProducts(opts: { featured?: boolean; categorySlug?: string } = {}): Promise<Product[]> {
  let q = supabase.from('products').select(PRODUCT_SELECT).eq('is_active', true).order('created_at', { ascending: false });
  if (opts.featured) q = q.eq('is_featured', true);
  const { data, error } = await q;
  if (error) throw error;
  let list = (data ?? []) as Product[];
  if (opts.categorySlug) list = list.filter((p) => p.categories?.slug === opts.categorySlug);
  return list;
}
export async function fetchProduct(slug: string): Promise<Product | null> {
  const { data, error } = await supabase.from('products').select(PRODUCT_SELECT).eq('slug', slug).eq('is_active', true).maybeSingle();
  if (error) throw error;
  return (data as Product) ?? null;
}
export async function fetchReviews(productId?: string): Promise<Review[]> {
  let q = supabase.from('reviews').select('*').eq('is_approved', true).order('sort_order').order('created_at', { ascending: false });
  if (productId) q = q.eq('product_id', productId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Review[];
}
export async function fetchSetting<T>(key: string): Promise<T | null> {
  const { data } = await supabase.from('site_settings').select('value').eq('key', key).maybeSingle();
  return (data?.value as T) ?? null;
}

/** Calls an authenticated serverless function (api/<name>). */
export async function callFunction<T>(name: string, body: unknown): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`/api/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 202) return json as T;
  if (!res.ok) throw new Error((json as { error?: string }).error || 'Request failed');
  return json as T;
}

export function stockLabel(p: Product): { text: string; ok: boolean } {
  if (p.made_to_order) return { text: 'Made to order', ok: true };
  const total = (p.product_variants ?? []).reduce((s, v) => s + v.stock, 0);
  return total > 0 ? { text: 'In Stock', ok: true } : { text: 'Out of Stock', ok: false };
}

export async function fetchBanners(): Promise<Banner[]> {
  const { data, error } = await supabase.from('banners').select('*').eq('is_active', true).order('sort_order');
  if (error) throw error;   // a failed request must not look like "no banners" (the slider keeps what it already shows)
  return (data ?? []) as Banner[];
}
export async function fetchVideos(): Promise<SiteVideo[]> {
  const { data } = await supabase.from('site_videos').select('*').eq('is_active', true).order('sort_order');
  return (data ?? []) as SiteVideo[];
}

/** The admin-written page for one garment, or null when there is none (or migration 014 has not been run yet: the Services page then builds itself from the products). */
export async function fetchGarmentInfo(categoryId: string): Promise<GarmentInfo | null> {
  const { data, error } = await supabase.from('garment_info').select('*').eq('category_id', categoryId).eq('is_active', true).maybeSingle();
  if (error || !data) return null;
  return cleanGarmentInfo(data as Record<string, unknown>);
}
