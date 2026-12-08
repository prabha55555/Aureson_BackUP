// Search engines and link previews (WhatsApp, Facebook, X, LinkedIn, Google, Bing) read the HTML they are given. The site is a
// single-page app, so every URL would otherwise show the home page's title, description and picture. For these crawlers only,
// vercel.json routes page requests here: the normal index.html is fetched and its <head> is replaced with this page's own
// title, description, canonical address, share picture and structured data. People never come through here.
import type { Handler } from './types.js';
import { adminClient } from './_lib.js';
import { esc, siteUrl } from './_mail.js';
import { ogUrl } from '../shared/media.js';

const NAME = 'Aureson Apparels';
const PAGES: Record<string, { t: string; d: string; noindex?: boolean }> = {
  '/shop': { t: 'Shop', d: 'Comfort tees, tank tops, stringers, gym and hybrid shorts, track pants and hoodies. Filter by size, colour, price and offers.' },
  '/custom-tshirts': { t: 'Custom T-shirts', d: 'Custom printed and embroidered T-shirts for teams, schools and brands. Upload your design and get a quotation on WhatsApp.' },
  '/bulk-enquiry': { t: 'Bulk orders', d: 'Bulk T-shirts, gym wear and uniforms with custom printing and embroidery. Share your requirement and we will send a quotation.' },
  '/services': { t: 'Services', d: 'Custom printing and embroidery, bulk orders, ready-stock gym wear and delivery across India from Tiruppur.' },
  '/reviews': { t: 'Customer reviews', d: 'What customers say about Aureson Apparels T-shirts, gym wear and custom orders.' },
  '/about': { t: 'About us', d: 'Aureson Apparels is a Tiruppur knitwear maker: quality tees, gym wear and custom team apparel.' },
  '/faq': { t: 'FAQs', d: 'Answers about ordering, custom printing, bulk orders, shipping, returns and payments at Aureson Apparels.' },
  '/contact': { t: 'Contact us', d: 'Talk to Aureson Apparels in Tiruppur: call, WhatsApp or send an enquiry for custom and bulk orders.' },
  '/shipping-policy': { t: 'Shipping policy', d: 'How and when Aureson Apparels delivers across India.' },
  '/returns-policy': { t: 'Returns & refunds', d: 'Returns, exchanges and refunds at Aureson Apparels.' },
  '/privacy-policy': { t: 'Privacy policy', d: 'How Aureson Apparels collects, uses and protects your information.' },
  '/terms': { t: 'Terms & conditions', d: 'The terms for using the Aureson Apparels website and buying from us.' },
  '/cookies': { t: 'Cookies policy', d: 'How the Aureson Apparels website uses cookies.' },
};
const PRIVATE = /^\/(admin|staff-login|account|orders|checkout|cart|login|register|forgot-password|reset-password|invoice|order-success|wishlist|newsletter)/;

const jsonSafe = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c');
const swap = (html: string, re: RegExp, tag: string) => (re.test(html) ? html.replace(re, tag) : html.replace('</head>', `${tag}\n</head>`));

export const handler: Handler = async (event) => {
  const raw = '/' + (event.queryStringParameters?.p ?? '').replace(/^\/+|\/+$/g, '');
  const path = raw.length > 200 ? '/' : raw;
  const host = event.headers['x-forwarded-host'] || event.headers.host || '';
  const origin = siteUrl() || (host ? `https://${host}` : '');
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' };

  let title = ''; let desc = ''; let image = `${origin}/og.png`; let noindex = PRIVATE.test(path); let type = 'website'; const ld: unknown[] = [];
  try {
    const m = path.match(/^\/product\/([A-Za-z0-9_-]+)$/);
    if (m) {
      const { data: p } = await adminClient().from('products').select('name, slug, description, meta_title, meta_description, image_urls, price, is_active, categories(name)').eq('slug', m[1]).eq('is_active', true).maybeSingle();
      if (p) {
        const pr = p as any;
        title = `${pr.meta_title || pr.name} | ${NAME}`; desc = String(pr.meta_description || pr.description || `${pr.name} from ${NAME}, made in Tiruppur.`).replace(/\s+/g, ' ').slice(0, 300);
        if (pr.image_urls?.[0]) image = ogUrl(pr.image_urls[0]); type = 'product';
        ld.push({ '@context': 'https://schema.org', '@type': 'Product', name: pr.name, description: desc, image: pr.image_urls ?? [], sku: pr.slug, brand: { '@type': 'Brand', name: NAME }, offers: { '@type': 'Offer', url: origin + path, priceCurrency: 'INR', price: String(pr.price) } });
        ld.push({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: origin + '/' }, { '@type': 'ListItem', position: 2, name: 'Shop', item: origin + '/shop' }, { '@type': 'ListItem', position: 3, name: pr.name, item: origin + path }] });
      } else noindex = true;
    } else if (PAGES[path]) { title = `${PAGES[path].t} | ${NAME}`; desc = PAGES[path].d; }
    else if (PRIVATE.test(path)) { title = NAME; noindex = true; }
    else if (path !== '/') noindex = true;   // a path the site does not have: do not let it be indexed as a copy of the home page
  } catch (e) { console.error('page meta failed', e); }

  let html = '';
  try { const r = await fetch(`${origin}/index.html`); if (r.ok) html = await r.text(); } catch { /* shown below */ }
  if (!html) html = `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>${NAME}</title></head><body><div id="root"></div><noscript>${NAME}: please enable JavaScript.</noscript></body></html>`;

  if (title || noindex) {
    const url = origin + (path === '/' ? '' : path);
    if (title) {
      html = swap(html, /<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
      html = swap(html, /<meta name="description"[^>]*>/, `<meta name="description" content="${esc(desc)}" />`);
      html = swap(html, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(title)}" />`);
      html = swap(html, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(desc)}" />`);
      html = swap(html, /<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${esc(image)}" />`);
      html = swap(html, /<meta property="og:type"[^>]*>/, `<meta property="og:type" content="${type}" />`);
      html = swap(html, /<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${esc(title)}" />`);
      html = swap(html, /<meta name="twitter:image"[^>]*>/, `<meta name="twitter:image" content="${esc(image)}" />`);
    }
    html = swap(html, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${esc(url)}" />`);
    html = swap(html, /<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${esc(url)}" />`);
    html = swap(html, /<meta name="robots"[^>]*>/, `<meta name="robots" content="${noindex ? 'noindex,nofollow' : 'index,follow'}" />`);
    for (const o of ld) html = html.replace('</head>', `<script type="application/ld+json">${jsonSafe(o)}</script>\n</head>`);
  }
  return { statusCode: 200, headers: noindex ? { ...headers, 'X-Robots-Tag': 'noindex' } : headers, body: html };
};
