import type { Handler } from './types.js';
import { adminClient, env } from './_lib.js';
import { esc, siteUrl } from './_mail.js';

const STATIC = ['/', '/shop', '/custom-tshirts', '/services', '/bulk-enquiry', '/reviews', '/about', '/faq', '/contact', '/shipping-policy', '/returns-policy', '/privacy-policy', '/terms', '/cookies'];

export const handler: Handler = async () => {
  const base = siteUrl();
  try {
    const db = adminClient(); void env;
    const [{ data: products }, { data: cats }] = await Promise.all([
      db.from('products').select('slug, created_at, updated_at, image_urls').eq('is_active', true),
      db.from('categories').select('slug').eq('is_active', true),
    ]);
    const url = (loc: string, lastmod?: string, images: string[] = [], priority?: string) =>
      `<url><loc>${esc(base + loc)}</loc>${lastmod ? `<lastmod>${esc(lastmod.slice(0, 10))}</lastmod>` : ''}${priority ? `<priority>${priority}</priority>` : ''}${images.slice(0, 5).map((i) => `<image:image><image:loc>${esc(i)}</image:loc></image:image>`).join('')}</url>`;
    // category filters (/shop?cat=...) are not listed: their canonical address is /shop, and a sitemap must list canonical addresses only
    void cats;
    const today = new Date().toISOString();
    const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${STATIC.map((p) => url(p, today, [], p === '/' ? '1.0' : p === '/shop' ? '0.9' : '0.6')).join('')}${(products ?? []).map((p: any) => url(`/product/${p.slug}`, p.updated_at || p.created_at, (p.image_urls ?? []).filter((u: string) => /^https?:/.test(u)), '0.8')).join('')}</urlset>`;
    return { statusCode: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }, body: xml };
  } catch (e) {
    console.error('sitemap failed', e);
    return { statusCode: 500, headers: { 'Content-Type': 'text/plain' }, body: 'Sitemap unavailable' };
  }
};
