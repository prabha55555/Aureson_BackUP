// Run with: npm run test:logic   (pure logic: pricing, coupons, shop filters)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { couponDiscount, effectivePercent, priceLines, unitPrice, type Coupon } from '../shared/pricing';
import { applyFilters, EMPTY_FILTERS, facets, fromParams, isNew, toParams, type Filters } from '../src/lib/shopFilter';
import type { Product } from '../src/lib/types';
import { amountInWords, gstBreakup } from '../shared/invoice';
import { isTamilNaduPincode, isValidPincode, parseEta } from '../shared/delivery';
import { checkEnv } from '../shared/envSpec';
import { garmentFor } from '../src/lib/placeholder';
import { SAMPLE_PRODUCTS, SIZES } from './sample-products';
import { cld, imgSrcSet, imgUrl, isCloudinary, ogUrl, videoPoster, videoUrl, VIDEO_TX } from '../shared/media';
import { cloudinarySignature } from '../server/cloudinary-sign';
import { collectUrls, mediaKind, migrate, parseSupabaseUrl, publicIdFor, replaceUrls, rollback, type Db, type Row } from '../shared/mediaMigrate';
import { applyPinResult, matchState, parsePostalResponse, type PinResult } from '../src/lib/pincode';
import { pincodeStateConflict } from '../shared/delivery';
import { cleanGarmentInfo, derivedBenefits, derivedSpecs, enquiryProductFor, garmentImages } from '../src/lib/garments';

let n = 0; const pending: Promise<void>[] = [];
const t = (name: string, fn: () => void | Promise<void>) => {
  const r = fn();
  if (r instanceof Promise) pending.push(r.then(() => { n++; console.log('ok -', name); }));
  else { n++; console.log('ok -', name); }
};
const day = 86400000; const NOW = Date.parse('2026-10-24T00:00:00Z');

// ---- pricing ----
t('discount percent applies to unit price', () => assert.equal(unitPrice(500, 20), 400));
t('bulk tier beats a smaller product discount', () => assert.equal(effectivePercent({ discount_percent: 5, bulk_tiers: [{ min_qty: 30, percent: 12 }] }, 30), 12));
t('bulk tier not reached keeps product discount', () => assert.equal(effectivePercent({ discount_percent: 5, bulk_tiers: [{ min_qty: 30, percent: 12 }] }, 29), 5));
t('bulk tiers use quantity summed across sizes of the same product', () => {
  const r = priceLines([
    { productId: 'a', basePrice: 100, quantity: 20, discount_percent: 0, bulk_tiers: [{ min_qty: 30, percent: 10 }] },
    { productId: 'a', basePrice: 100, quantity: 10, discount_percent: 0, bulk_tiers: [{ min_qty: 30, percent: 10 }] },
    { productId: 'b', basePrice: 200, quantity: 1, discount_percent: 0, bulk_tiers: [] },
  ]);
  assert.deepEqual(r.lines.map((l) => l.unit), [90, 90, 200]); assert.equal(r.subtotal, 2900); assert.equal(r.listTotal, 3200);
});
t('discount is capped at 90%', () => assert.equal(effectivePercent({ discount_percent: 99, bulk_tiers: [] }, 1), 90));
const base: Coupon = { code: 'SAVE10', kind: 'percent', value: 10, min_order: 500, max_uses: 2, used_count: 0, expires_at: null, is_active: true };
t('percent coupon', () => assert.deepEqual(couponDiscount(base, 1000), { ok: true, amount: 100 }));
t('flat coupon never exceeds the subtotal', () => assert.equal(couponDiscount({ ...base, kind: 'flat', value: 5000, min_order: 0 }, 300).amount, 300));
t('coupon below min order rejected', () => assert.equal(couponDiscount(base, 400).ok, false));
t('coupon used up rejected', () => assert.equal(couponDiscount({ ...base, used_count: 2 }, 1000).ok, false));
t('expired coupon rejected', () => assert.equal(couponDiscount({ ...base, expires_at: '2020-01-01T00:00:00Z' }, 1000, new Date(NOW)).ok, false));
t('inactive coupon rejected', () => assert.equal(couponDiscount({ ...base, is_active: false }, 1000).ok, false));
t('unknown coupon rejected', () => assert.equal(couponDiscount(null, 1000).ok, false));

// ---- filters ----
const v = (size: string, color: string, stock: number) => ({ id: size + color, product_id: '', size, color, sku: null, price_override: null, stock });
const mk = (o: Partial<Product> & { slug: string }): Product => ({
  id: o.slug, name: o.slug, description: null, category_id: null, fabric: 'Cotton', gsm: 180, sleeve: null, price: 500, mrp: null, weight_grams: 250, min_order_qty: 1,
  made_to_order: false, image_urls: [], is_active: true, is_featured: false, categories: { name: 'Tees', slug: 'round-neck', body_part: 'upper' }, product_variants: [],
  long_description: null, highlights: [], details: {}, how_to_use: null, care_instructions: null, discount_percent: 0, bulk_tiers: [], offers: [], new_arrival: false,
  created_at: new Date(NOW - 90 * day).toISOString(), ...o,
});
const P = [
  mk({ slug: 'tee-black-m', price: 400, product_variants: [v('M', 'Black', 5), v('L', 'Red', 0)] }),
  mk({ slug: 'tank-white-s', price: 300, fabric: 'Polyester', categories: { name: 'Tank Tops', slug: 'tank-tops', body_part: 'upper' }, product_variants: [v('S', 'White', 3)], created_at: new Date(NOW - 5 * day).toISOString() }),
  mk({ slug: 'gym-short', price: 700, discount_percent: 20, categories: { name: 'Gym Shorts', slug: 'gym-shorts', body_part: 'lower' }, product_variants: [v('M', 'Black', 0), v('L', 'Navy', 2)] }),
  mk({ slug: 'track', price: 900, categories: { name: 'Track Pants', slug: 'tracks', body_part: 'lower' }, made_to_order: true, product_variants: [v('M', 'Grey', 0)], bulk_tiers: [{ min_qty: 30, percent: 10 }] }),
  mk({ slug: 'flagged-new', price: 350, new_arrival: true, product_variants: [v('M', 'Black', 1)] }),
];
const F = (o: Partial<Filters>): Filters => ({ ...EMPTY_FILTERS, ...o });
const slugs = (f: Partial<Filters>) => applyFilters(P, F(f), NOW).map((p) => p.slug).sort();

t('upper body', () => assert.deepEqual(slugs({ body: 'upper' }), ['flagged-new', 'tank-white-s', 'tee-black-m']));
t('lower body', () => assert.deepEqual(slugs({ body: 'lower' }), ['gym-short', 'track']));
t('category filter (multi)', () => assert.deepEqual(slugs({ cats: ['gym-shorts', 'tracks'] }), ['gym-short', 'track']));
t('price uses the discounted price (700 - 20% = 560)', () => { assert.deepEqual(slugs({ min: 500, max: 600 }), ['gym-short']); assert.deepEqual(slugs({ max: 350 }), ['flagged-new', 'tank-white-s']); });
t('size + colour must match the SAME variant', () => assert.deepEqual(slugs({ sizes: ['L'], colors: ['Black'] }), [])); // L exists only in Red/Navy
t('size M + Black matches (sold-out variants still match without the stock filter)', () => assert.deepEqual(slugs({ sizes: ['M'], colors: ['black'] }), ['flagged-new', 'gym-short', 'tee-black-m']));
t('size M + Black + in stock excludes the sold-out gym short', () => assert.deepEqual(slugs({ sizes: ['M'], colors: ['black'], inStock: true }), ['flagged-new', 'tee-black-m']));
t('in-stock honours the matching variant (L/Red has 0 stock)', () => assert.deepEqual(slugs({ sizes: ['L'], colors: ['Red'], inStock: true }), []));
t('in-stock keeps made-to-order items', () => assert.ok(slugs({ inStock: true }).includes('track')));
t('in-stock drops sold-out products', () => assert.ok(!slugs({ inStock: true, cats: ['gym-shorts'], sizes: ['M'] }).includes('gym-short')));
t('fabric filter is case-insensitive', () => assert.deepEqual(slugs({ fabrics: ['polyester'] }), ['tank-white-s']));
t('on offer = discount, bulk tier or offer text', () => assert.deepEqual(slugs({ onOffer: true }), ['gym-short', 'track']));
t('new arrivals = flag OR created within 30 days', () => { assert.deepEqual(slugs({ newOnly: true }), ['flagged-new', 'tank-white-s']); assert.equal(isNew(P[0], NOW), false); });
t('search words (all must match)', () => assert.deepEqual(slugs({ q: 'gym shorts' }), ['gym-short']));
t('sort low/high/discount', () => {
  assert.equal(applyFilters(P, F({ sort: 'low' }), NOW)[0].slug, 'tank-white-s');
  assert.equal(applyFilters(P, F({ sort: 'high' }), NOW)[0].slug, 'track');
  assert.equal(applyFilters(P, F({ sort: 'discount' }), NOW)[0].slug, 'gym-short');
});
t('combined: lower + on offer + in stock', () => assert.deepEqual(slugs({ body: 'lower', onOffer: true, inStock: true }), ['gym-short', 'track']));
t('facets', () => { const f = facets(P); assert.deepEqual(f.sizes, ['S', 'M', 'L']); assert.ok(f.colors.includes('Navy')); assert.equal(f.minPrice, 300); assert.equal(f.maxPrice, 900); });
t('URL round-trip', () => {
  const f = F({ cats: ['tracks'], body: 'lower', sizes: ['M', 'L'], min: 100, max: 900, inStock: true, onOffer: true, newOnly: true, sort: 'low', q: 'gym' });
  assert.deepEqual(fromParams(toParams(f)), f);
});
t('route category is merged in', () => assert.deepEqual(fromParams(new URLSearchParams(), 'hoodies').cats, ['hoodies']));

// ---- GST invoice ----
t('gst: intra-state splits into CGST + SGST', () => { const g = gstBreakup(1050, 5, 'Tamil Nadu', 'Tamil Nadu'); assert.equal(g.taxable, 1000); assert.equal(g.cgst, 25); assert.equal(g.sgst, 25); assert.equal(g.igst, 0); });
t('gst: inter-state uses IGST', () => { const g = gstBreakup(1050, 5, 'Kerala', 'Tamil Nadu'); assert.equal(g.igst, 50); assert.equal(g.cgst + g.sgst, 0); });
t('gst: odd amounts still add up to the total', () => { const g = gstBreakup(999, 5, 'Tamil Nadu', 'Tamil Nadu'); assert.equal(Math.round((g.taxable + g.cgst + g.sgst) * 100) / 100, 999); });
t('amount in words (Indian system)', () => { assert.equal(amountInWords(1234.5), 'Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only'); assert.equal(amountInWords(250000), 'Rupees Two Lakh Fifty Thousand Only'); assert.equal(amountInWords(0), 'Rupees Zero Only'); });

// ---- delivery check ----
t('pincode validation', () => { assert.ok(isValidPincode('641001')); assert.ok(!isValidPincode('041001')); assert.ok(!isValidPincode('64100')); });
t('Tamil Nadu pincode detection', () => { assert.ok(isTamilNaduPincode('641604')); assert.ok(isTamilNaduPincode('600001')); assert.ok(!isTamilNaduPincode('560001')); assert.ok(!isTamilNaduPincode('682001')); });
t('delivery ETA parsing with fallback', () => { assert.deepEqual(parseEta('3-5', { minDays: 1, maxDays: 2 }), { minDays: 3, maxDays: 5 }); assert.deepEqual(parseEta('soon', { minDays: 1, maxDays: 2 }), { minDays: 1, maxDays: 2 }); });
// ---- environment checks (shared/envSpec.ts) ----
const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;
const goodEnv = {
  SUPABASE_URL: 'https://abcd1234.supabase.co', VITE_SUPABASE_URL: 'https://abcd1234.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: jwt('service_role'), VITE_SUPABASE_ANON_KEY: jwt('anon'),
  RAZORPAY_KEY_ID: 'rzp_test_AbC123xyz789', RAZORPAY_KEY_SECRET: 'secretvalue123', RAZORPAY_WEBHOOK_SECRET: 'whsec_value_456',
  RESEND_API_KEY: 're_realkey123', MAIL_FROM: 'Aureson Apparels <orders@auresonapparels.com>', SITE_URL: 'https://www.auresonapparels.com', VITE_SITE_URL: 'https://www.auresonapparels.com',
  NEWSLETTER_SECRET: 'n'.repeat(32), CRON_SECRET: 'c'.repeat(32),
};
const bad = (env: Record<string, string>, name: string) => checkEnv({ ...goodEnv, ...env }).some((f) => f.level === 'error' && f.name === name);
t('env: a complete, correct setup has no errors', () => assert.ok(!checkEnv(goodEnv).some((f) => f.level === 'error')));
t('env: missing required variables are reported', () => { const f = checkEnv({}); assert.ok(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'].every((k) => f.some((x) => x.level === 'error' && x.name === k))); });
t('env: .env.example placeholders count as not set', () => assert.ok(bad({ RAZORPAY_KEY_SECRET: 'YOUR_RAZORPAY_KEY_SECRET' }, 'RAZORPAY_KEY_SECRET') && bad({ SUPABASE_URL: '', VITE_SUPABASE_URL: '' }, 'SUPABASE_URL')));
t('env: service_role key in the browser variable is a critical error', () => assert.ok(bad({ VITE_SUPABASE_ANON_KEY: jwt('service_role') }, 'VITE_SUPABASE_ANON_KEY')));
t('env: same key in both places is a critical error', () => assert.ok(bad({ VITE_SUPABASE_ANON_KEY: goodEnv.SUPABASE_SERVICE_ROLE_KEY }, 'VITE_SUPABASE_ANON_KEY')));
t('env: new-style sb_secret key in the browser is caught', () => assert.ok(bad({ VITE_SUPABASE_ANON_KEY: 'sb_secret_abc123' }, 'VITE_SUPABASE_ANON_KEY')));
t('env: anon key used as the server key is caught', () => assert.ok(bad({ SUPABASE_SERVICE_ROLE_KEY: jwt('anon') }, 'SUPABASE_SERVICE_ROLE_KEY')));
t('env: any VITE_ variable holding a secret value is caught', () => assert.ok(bad({ VITE_RAZORPAY_KEY_ID: 'secretvalue123' }, 'VITE_RAZORPAY_KEY_ID')));
t('env: server and browser pointing at different databases is an error', () => assert.ok(bad({ VITE_SUPABASE_URL: 'https://other.supabase.co' }, 'VITE_SUPABASE_URL')));
t('env: Razorpay key must look like rzp_test_ / rzp_live_', () => assert.ok(bad({ RAZORPAY_KEY_ID: 'not-a-key' }, 'RAZORPAY_KEY_ID')));
t('env: an untouched copy of .env.example is NOT accepted as configured', () => {
  const example: Record<string, string> = {};
  for (const line of fs.readFileSync('.env.example', 'utf8').split(/\r?\n/)) { const m = line.match(/^([A-Z_]+)=(.*)$/); if (m) example[m[1]] = m[2]; }
  const f = checkEnv(example);
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'])
    assert.ok(f.some((x) => x.level === 'error' && x.name === k), `${k} placeholder was accepted`);
  assert.ok(f.some((x) => x.name === 'NEWSLETTER_SECRET') && f.some((x) => x.name === 'CRON_SECRET'), 'random-string placeholders were accepted');
});
t('env: findings never contain secret values', () => { const f = JSON.stringify(checkEnv({ ...goodEnv, VITE_SUPABASE_ANON_KEY: jwt('service_role') })); assert.ok(!f.includes('secretvalue123') && !f.includes(goodEnv.SUPABASE_SERVICE_ROLE_KEY)); });
// ---- reference artwork and the example catalogue ----
t('artwork: a category and product name pick the matching garment', () => {
  const g = (name: string, categorySlug?: string, bodyPart?: string) => garmentFor({ name, categorySlug, bodyPart });
  assert.equal(g('Heavyweight Hoodie', 'hoodies', 'upper'), 'hoodie');
  assert.equal(g('Track Jacket', 'jackets', 'upper'), 'jacket');
  assert.equal(g('Dry-fit Sport Polo', 'dryfit-polos', 'upper'), 'polo');
  assert.equal(g('Gym Tank Top', 'tank-tops', 'upper'), 'tank');
  assert.equal(g('Stringer Vest', 'stringers', 'upper'), 'tank');
  assert.equal(g('Oversize Drop Shoulder Tee', 'oversize', 'upper'), 'oversize');
  assert.equal(g('Active Performance Tee', 'active', 'upper'), 'active');
  assert.equal(g('Aureson Comfort Tee', 'comfort-tees', 'upper'), 'tee');
  assert.equal(g('Track Pants', 'tracks', 'lower'), 'pants');
  assert.equal(g('Hybrid Shorts', 'hybrid-shorts', 'lower'), 'shorts');
  assert.equal(g('Something new', undefined, 'lower'), 'shorts');
  assert.equal(g('Something new'), 'tee');
});
t('example catalogue: valid slugs, unique, prices below MRP, every garment type shown', () => {
  const slugs = SAMPLE_PRODUCTS.map((p) => p.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const p of SAMPLE_PRODUCTS) {
    assert.match(p.slug, /^sample-[a-z0-9-]+$/); assert.ok(p.name.length >= 2 && p.name.length <= 160); assert.ok(p.price > 0 && p.price < p.mrp, p.slug);
    assert.ok(p.gsm >= 80 && p.gsm <= 600, p.slug); assert.ok(p.colours.length >= 3 && SIZES.length === 5); assert.ok((p.discount ?? 0) >= 0 && (p.discount ?? 0) <= 90);
  }
  const kinds = new Set(SAMPLE_PRODUCTS.map((p) => garmentFor({ name: p.name, categorySlug: p.category, bodyPart: /shorts|tracks/.test(p.category) ? 'lower' : 'upper' })));
  for (const k of ['tee', 'oversize', 'polo', 'active', 'hoodie', 'jacket', 'tank', 'shorts', 'pants']) assert.ok(kinds.has(k as never), 'no sample product draws as ' + k);
});

// ---- Vercel deployment shape ----
t('deploy: api/ holds at most 12 function files (the free Hobby plan refuses more), and vercel.json only names files that exist', () => {
  const fns = fs.readdirSync('api').filter((f) => /\.(ts|js|mjs)$/.test(f));
  assert.ok(fns.length >= 1 && fns.length <= 12, `api/ has ${fns.length} files; each one is a Vercel function and Hobby allows 12. Add endpoints to server/routes.ts instead.`);
  const v = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as { functions?: Record<string, unknown> };
  for (const f of Object.keys(v.functions ?? {})) assert.ok(fs.existsSync(f), `vercel.json names ${f}, which does not exist`);
});
t('deploy: every server handler is routed, and robots, sitemap and /api/* are rewritten to the router', async () => {
  const { ROUTES } = await import('../server/routes');
  const handlers = fs.readdirSync('server').filter((f) => f.endsWith('.ts') && !f.startsWith('_') && !['adapter.ts', 'types.ts', 'routes.ts'].includes(f)).map((f) => f.replace(/\.ts$/, '')).sort();
  assert.deepEqual(Object.keys(ROUTES).sort(), handlers);
  const rw = (JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as { rewrites: { source: string; destination: string }[] }).rewrites;
  const dest = (src: string) => rw.find((r) => r.source === src)?.destination;
  assert.equal(dest('/sitemap.xml'), '/api/router?route=sitemap');
  assert.equal(dest('/robots.txt'), '/api/router?route=robots');
  assert.equal(dest('/api/:path*'), '/api/router?route=:path*');
  assert.ok(rw.findIndex((r) => r.source === '/api/:path*') < rw.findIndex((r) => r.destination === '/index.html'), 'the SPA fallback must come last');
});
t('deploy: the router answers an unknown endpoint with 404 and runs a known one', async () => {
  const router = (await import('../api/router')).default;
  const call = async (url: string) => {
    let status = 0; let body = '';
    const req = Object.assign((async function* () { /* no body */ })(), { url, method: 'GET', headers: {} });
    const res = { statusCode: 200, setHeader() { /* ignored */ }, end(b?: string) { body = String(b ?? ''); } };
    await router(req as never, res as never); status = res.statusCode; return { status, body };
  };
  assert.equal((await call('/api/router?route=nope')).status, 404);
  assert.equal((await call('/api/router')).status, 404);
  const robots = await call('/api/router?route=robots');
  assert.equal(robots.status, 200); assert.match(robots.body, /User-agent/);
});


// ---- Cloudinary: delivery addresses and the upload signature ----
const CL_IMG = 'https://res.cloudinary.com/demo/image/upload/v1700000000/aureson/shirt.jpg';
const CL_VID = 'https://res.cloudinary.com/demo/video/upload/v1700000000/aureson/clip.mp4';
t('media: a Cloudinary picture gets its size and format in the address, other addresses are left alone', () => {
  assert.equal(imgUrl(CL_IMG, 640), 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_640/v1700000000/aureson/shirt.jpg');
  const sb = 'https://abc.supabase.co/storage/v1/object/public/site-media/x.jpg';
  assert.equal(imgUrl(sb, 640), sb); assert.equal(cld(null, 'w_1'), ''); assert.ok(!isCloudinary(sb)); assert.equal(imgSrcSet(sb, [300, 600]), undefined);
  assert.match(imgSrcSet(CL_IMG, [300, 600]) ?? '', /w_300.* 300w, .*w_600.* 600w/);
});
t('media: video delivery is the light H.264 version, with a poster from its first frame; share pictures are JPEG', () => {
  assert.equal(videoUrl(CL_VID), `https://res.cloudinary.com/demo/video/upload/${VIDEO_TX}/v1700000000/aureson/clip.mp4`);
  assert.equal(videoPoster(CL_VID), 'https://res.cloudinary.com/demo/video/upload/so_0,f_jpg,q_auto,c_limit,w_1280/v1700000000/aureson/clip.jpg');
  assert.equal(videoPoster(CL_IMG), undefined);
  assert.match(ogUrl(CL_IMG), /f_jpg/);
});
t('cloudinary: the upload signature matches the example in the Cloudinary documentation', () => {
  assert.equal(cloudinarySignature({ eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop', public_id: 'sample_image', timestamp: 1315060510 }, 'abcd'), 'bfd09f95f331f558cbd1320e67aa8d488770583e');
});

// ---- moving media from Supabase to Cloudinary ----
const SB = 'https://abc.supabase.co/storage/v1/object/public';
t('migrate: Supabase storage addresses are recognised, anything else is not', () => {
  assert.deepEqual(parseSupabaseUrl(`${SB}/product-images/3f2a.jpg`), { bucket: 'product-images', path: '3f2a.jpg' });
  assert.deepEqual(parseSupabaseUrl(`${SB}/site-media/folder/My%20Pic.png?t=123`), { bucket: 'site-media', path: 'folder/My Pic.png' });
  assert.deepEqual(parseSupabaseUrl('https://cdn.example.com/storage/v1/object/public/site-media/a.webp'), { bucket: 'site-media', path: 'a.webp' });
  assert.equal(parseSupabaseUrl(CL_IMG), null); assert.equal(parseSupabaseUrl('https://example.com/a.jpg'), null); assert.equal(parseSupabaseUrl(`${SB}/onlybucket`), null); assert.equal(parseSupabaseUrl(`${SB}/bucket/`), null);
});
t('migrate: pictures and videos are told apart by extension; 3D models and SVG are left alone', () => {
  assert.equal(mediaKind('a.JPG'), 'image'); assert.equal(mediaKind('a.webp'), 'image'); assert.equal(mediaKind('clip.mp4'), 'video'); assert.equal(mediaKind('x/clip.MOV'), 'video');
  assert.equal(mediaKind('model.glb'), null); assert.equal(mediaKind('logo.svg'), null); assert.equal(mediaKind('noext'), null);
});
t('migrate: the Cloudinary public id comes from the old path, so a re-run finds the same asset', () => {
  assert.equal(publicIdFor('product-images', '3f2a.jpg'), 'aureson/migrated/product-images/3f2a');
  assert.equal(publicIdFor('site-media', 'folder/My Pic (1).png'), 'aureson/migrated/site-media/folder/My_Pic__1_');
  assert.equal(publicIdFor('site-media', 'a.jpg'), publicIdFor('site-media', 'a.jpg'));
});
t('migrate: addresses are found and replaced inside strings, lists and JSON, and only the ones that have a new address', () => {
  const a = `${SB}/site-media/a.jpg`; const b = `${SB}/site-media/b.jpg`; const json = JSON.stringify([{ image: a, link: 'https://instagram.com/p/x' }, { image: b }]);
  assert.deepEqual(collectUrls(json).sort(), [a, b]); assert.deepEqual(collectUrls([a, 'plain', 5]), [a]); assert.deepEqual(collectUrls(null), []);
  assert.equal(replaceUrls(json, { [a]: 'https://res.cloudinary.com/d/image/upload/v1/a.jpg' }), json.replace(a, 'https://res.cloudinary.com/d/image/upload/v1/a.jpg'));
  assert.deepEqual(replaceUrls([a, 'x'], { [a]: 'N' }), ['N', 'x']);
  const same = [a]; assert.equal(replaceUrls(same, {}), same);   // nothing to change: the very same value comes back
  assert.equal(JSON.parse(replaceUrls(json, { [a]: 'N' }) as string)[0].link, 'https://instagram.com/p/x');
});

const A = `${SB}/product-images/aaa.jpg`; const B = `${SB}/product-images/bbb.png`; const V = `${SB}/site-media/clip.mp4`; const M = `${SB}/product-media/shirt.glb`; const R = `${SB}/review-media/rev.webp`;
const fakeData = (): Record<string, Row[]> => ({
  products: [{ id: 'p1', image_urls: [A, B], spin_images: [] }, { id: 'p2', image_urls: [CL_IMG], spin_images: [] }],
  categories: [{ id: 'c1', image_url: A }, { id: 'c2', image_url: null }],
  banners: [{ id: 'b1', desktop_url: B, mobile_url: null }],
  site_videos: [{ id: 'v1', video_url: V, poster_url: A }],
  reviews: [{ id: 'r1', photo_url: R, video_url: null }],
  site_content: [{ key: 'instagram_posts', value: JSON.stringify([{ image: B, link: 'x' }]) }, { key: 'hero_title', value: 'Made in Tiruppur' }, { key: 'model', value: M }],
});
const fakeDb = (data: Record<string, Row[]>, log: string[] = [], failWrite?: string): Db => ({
  read: async (table) => { if (!data[table]) throw new Error('relation does not exist'); return structuredClone(data[table]); },
  write: async (table, idColumn, id, patch) => { log.push(`write ${table}/${id}`); if (failWrite === `${table}/${id}`) throw new Error('boom'); const row = data[table].find((r) => String(r[idColumn]) === id)!; Object.assign(row, structuredClone(patch)); },
});
const fakeUpload = (calls: { url: string; kind: string; id: string }[], failFor: string[] = []) => async (url: string, kind: string, id: string) => {
  calls.push({ url, kind, id }); if (failFor.includes(url)) throw new Error('file too large');
  return `https://res.cloudinary.com/demo/${kind}/upload/v1/${id}.${kind === 'video' ? 'mp4' : 'jpg'}`;
};
t('migrate: a dry run reads and reports, and uploads and writes nothing', async () => {
  const data = fakeData(); const before = structuredClone(data); const log: string[] = []; const calls: { url: string; kind: string; id: string }[] = [];
  const r = await migrate(fakeDb(data, log), { apply: false, upload: fakeUpload(calls) });
  assert.deepEqual(data, before); assert.equal(log.length, 0); assert.equal(calls.length, 0);
  assert.deepEqual(r.files, { image: 3, video: 1 });   // aaa.jpg, bbb.png, rev.webp and clip.mp4: the .glb is not counted assert.equal(r.skipped.length, 1); assert.match(r.skipped[0].url, /shirt\.glb$/);
  assert.deepEqual(r.tablesSkipped, ['garment_info']); assert.equal(r.references, 9);   // the one not-there-yet table is skipped, not an error
});
t('migrate: apply uploads each file once, repoints every reference, leaves 3D models, Cloudinary addresses and other text alone', async () => {
  const data = fakeData(); const calls: { url: string; kind: string; id: string }[] = []; let planSeenBeforeWrite = false; const log: string[] = [];
  const r = await migrate(fakeDb(data, log), { apply: true, upload: fakeUpload(calls), beforeWrite: (p) => { planSeenBeforeWrite = log.length === 0 && p.changes.length > 0; } });
  assert.ok(planSeenBeforeWrite, 'the plan (with the old values) is handed over before the first row is written');
  assert.equal(calls.length, 4); assert.equal(new Set(calls.map((c) => c.url)).size, 4);   // aaa.jpg is used 3 times but uploaded once
  assert.equal(calls.find((c) => c.url === V)!.kind, 'video'); assert.equal(calls.find((c) => c.url === A)!.id, 'aureson/migrated/product-images/aaa');
  const cl = (id: string, kind = 'image') => `https://res.cloudinary.com/demo/${kind}/upload/v1/${id}.${kind === 'video' ? 'mp4' : 'jpg'}`;
  assert.deepEqual(data.products[0].image_urls, [cl('aureson/migrated/product-images/aaa'), cl('aureson/migrated/product-images/bbb')]);
  assert.deepEqual(data.products[1].image_urls, [CL_IMG]);   // already on Cloudinary
  assert.equal(data.categories[0].image_url, cl('aureson/migrated/product-images/aaa')); assert.equal(data.categories[1].image_url, null);
  assert.equal(data.site_videos[0].video_url, cl('aureson/migrated/site-media/clip', 'video')); assert.equal(data.site_videos[0].poster_url, cl('aureson/migrated/product-images/aaa'));
  assert.equal(JSON.parse(data.site_content[0].value as string)[0].image, cl('aureson/migrated/product-images/bbb')); assert.equal(JSON.parse(data.site_content[0].value as string)[0].link, 'x');
  assert.equal(data.site_content[1].value, 'Made in Tiruppur'); assert.equal(data.site_content[2].value, M);   // the 3D model stays on Supabase
  assert.ok(!log.includes('write products/p2'), 'a row with nothing to change is not written');
  assert.equal(r.failed.length, 0); assert.equal(r.writeErrors.length, 0);
});
t('migrate: a file that cannot be uploaded keeps its old address everywhere, and a second run finishes the job without repeating work', async () => {
  const data = fakeData(); const calls1: { url: string; kind: string; id: string }[] = [];
  const r1 = await migrate(fakeDb(data), { apply: true, upload: fakeUpload(calls1, [B]) });
  assert.equal(r1.failed.length, 1); assert.equal(r1.failed[0].url, B); assert.match(r1.failed[0].error, /too large/);
  assert.equal(data.banners[0].desktop_url, B); assert.ok((data.products[0].image_urls as string[]).includes(B)); assert.ok(!(data.products[0].image_urls as string[])[0].includes('supabase'));
  const calls2: { url: string; kind: string; id: string }[] = [];
  const r2 = await migrate(fakeDb(data), { apply: true, upload: fakeUpload(calls2) });
  assert.deepEqual(calls2.map((c) => c.url), [B], 'only the file that failed is tried again');
  assert.equal(r2.failed.length, 0); assert.equal(data.banners[0].desktop_url?.toString().includes('res.cloudinary.com'), true);
  const calls3: { url: string; kind: string; id: string }[] = []; const log3: string[] = [];
  await migrate(fakeDb(data, log3), { apply: true, upload: fakeUpload(calls3) });
  assert.equal(calls3.length, 0); assert.equal(log3.length, 0);   // a third run has nothing left to do
});
t('migrate: --limit moves only that many files; --tables only those tables', async () => {
  const data = fakeData(); const calls: { url: string; kind: string; id: string }[] = [];
  await migrate(fakeDb(data), { apply: true, limit: 2, concurrency: 1, upload: fakeUpload(calls) }); assert.equal(calls.length, 2);
  const d2 = fakeData(); const c2: { url: string; kind: string; id: string }[] = [];
  await migrate(fakeDb(d2), { apply: true, tables: ['banners'], upload: fakeUpload(c2) }); assert.deepEqual(c2.map((c) => c.url), [B]); assert.equal(d2.categories[0].image_url, A);
});
t('migrate: a row that cannot be written is reported and the others still go ahead', async () => {
  const data = fakeData(); const r = await migrate(fakeDb(data, [], 'banners/b1'), { apply: true, upload: fakeUpload([]) });
  assert.deepEqual(r.writeErrors.map((e) => `${e.table}/${e.id}`), ['banners/b1']); assert.equal(data.banners[0].desktop_url, B); assert.ok(String(data.categories[0].image_url).includes('cloudinary'));
});
t('migrate: rollback puts every changed value back exactly as it was', async () => {
  const data = fakeData(); const original = structuredClone(data); let plan: { changes: import('../shared/mediaMigrate').Change[] } = { changes: [] };
  await migrate(fakeDb(data), { apply: true, upload: fakeUpload([]), beforeWrite: (p) => { plan = structuredClone(p); } });
  assert.notDeepEqual(data, original);
  const back = await rollback(fakeDb(data), plan.changes); assert.equal(back.errors.length, 0); assert.deepEqual(data, original);
});

// ---- garment pages (Services page, above Bulk orders) ----
const gp = (over: Partial<Product> & { slug: string }): Product => ({ ...(SAMPLE_BASE as Product), ...over });
const SAMPLE_BASE: Partial<Product> = { id: 'x', name: 'Tee', description: null, category_id: null, fabric: 'Cotton', gsm: 180, sleeve: 'Half sleeve', price: 400, mrp: null, weight_grams: 250, min_order_qty: 1, made_to_order: false, image_urls: ['https://x/1.jpg'], is_active: true, is_featured: false, categories: { name: 'Tees', slug: 'round-neck', body_part: 'upper' }, long_description: null, highlights: ['Pre-shrunk fabric', 'Reinforced seams'], details: {}, how_to_use: null, care_instructions: null, discount_percent: 0, bulk_tiers: [], offers: [], new_arrival: false, created_at: '2026-01-01T00:00:00Z', product_variants: [{ id: 'v1', product_id: 'x', size: 'M', color: 'Red', sku: null, price_override: null, stock: 5 }, { id: 'v2', product_id: 'x', size: 'S', color: 'Black', sku: null, price_override: null, stock: 5 }] };
t('garments: a database row is cleaned into safe lists, and bad values cannot break the page', () => {
  const i = cleanGarmentInfo({ id: 'g', category_id: 'c', headline: '  Hello ', intro: '', images: ['a', '', 5, ' b '], price_from: '799', specs: [{ label: 'Fabric', value: 'Cotton' }, { label: '', value: 'x' }, null], benefits: [{ title: 'T', text: '' }, {}], features: 'oops', customisation: ['Print', ''], use_cases: null, is_active: false });
  assert.equal(i.headline, 'Hello'); assert.equal(i.intro, null); assert.deepEqual(i.images, ['a', 'b']); assert.equal(i.price_from, 799);
  assert.deepEqual(i.specs, [{ label: 'Fabric', value: 'Cotton' }]); assert.deepEqual(i.benefits, [{ title: 'T', text: '' }]); assert.deepEqual(i.features, []); assert.deepEqual(i.customisation, ['Print']); assert.deepEqual(i.use_cases, []); assert.equal(i.is_active, false);
  assert.equal(cleanGarmentInfo({ price_from: -4 }).price_from, null); assert.equal(cleanGarmentInfo({}).is_active, true);
});
t('garments: with no written specifications the page is built from the products (fabric, weight range, sizes, colours, price from)', () => {
  const rows = derivedSpecs([gp({ slug: 'a', gsm: 160, price: 500 }), gp({ slug: 'b', gsm: 240, fabric: 'Polyester', price: 399, discount_percent: 10 })]);
  const get = (l: string) => rows.find((r) => r.label === l)?.value;
  assert.equal(get('Fabric'), 'Cotton, Polyester'); assert.equal(get('GSM'), '160 to 240'); assert.equal(get('Sizes'), 'S, M'); assert.equal(get('Colours'), '2'); assert.equal(get('Sleeve'), 'Half sleeve');
  assert.match(get('Price from') ?? '', /359/);   // the lowest price a customer pays, after the discount
  assert.deepEqual(derivedSpecs([]), []); assert.equal(derivedSpecs([gp({ slug: 'c', gsm: 200 })]).find((r) => r.label === 'GSM')?.value, '200');
});
t('garments: benefits come from product highlights without repeats; pictures come from Admin, then the category tile, then the products', () => {
  assert.deepEqual(derivedBenefits([gp({ slug: 'a' }), gp({ slug: 'b', highlights: ['pre-shrunk fabric', 'Soft hand feel'] })]).map((b) => b.title), ['Pre-shrunk fabric', 'Reinforced seams', 'Soft hand feel']);
  const info = cleanGarmentInfo({ images: ['u1', 'u2'] }); const none = cleanGarmentInfo({});
  assert.deepEqual(garmentImages(info, 'cat.jpg', [gp({ slug: 'a' })]), ['u1', 'u2']); assert.deepEqual(garmentImages(none, 'cat.jpg', [gp({ slug: 'a' })]), ['cat.jpg']); assert.deepEqual(garmentImages(null, null, [gp({ slug: 'a' })]), ['https://x/1.jpg']);
});
t('garments: "Get a bulk quote" arrives with the matching garment chosen on the enquiry form', () => {
  assert.equal(enquiryProductFor('hoodies', 'Hoodies'), 'Hoodie'); assert.equal(enquiryProductFor('round-neck', 'Round Neck Tees'), 'Round neck T-shirt'); assert.equal(enquiryProductFor('new-thing', 'New Thing'), 'New Thing');
});

// ---- pincode: city and state auto-fill at checkout ----
t('pincode: a pincode and state that cannot both be right are caught without any lookup (Tamil Nadu or not decides the shipping price)', () => {
  assert.equal(pincodeStateConflict('641601', 'Tamil Nadu'), false); assert.equal(pincodeStateConflict('600001', 'Tamil Nadu'), false); assert.equal(pincodeStateConflict('643253', 'Tamil Nadu'), false);
  assert.equal(pincodeStateConflict('110001', 'Tamil Nadu'), true, 'Delhi pincode with Tamil Nadu chosen');
  assert.equal(pincodeStateConflict('560001', 'Tamil Nadu'), true); assert.equal(pincodeStateConflict('682001', 'Tamil Nadu'), true);
  assert.equal(pincodeStateConflict('641601', 'Karnataka'), true, 'Tamil Nadu pincode with another state chosen'); assert.equal(pincodeStateConflict('600001', 'Delhi'), true);
  assert.equal(pincodeStateConflict('605001', 'Puducherry'), false, 'Puducherry shares the range');
  assert.equal(pincodeStateConflict('110001', 'Delhi'), false); assert.equal(pincodeStateConflict('560001', 'Karnataka'), false);
  assert.equal(pincodeStateConflict('12345', 'Tamil Nadu'), false); assert.equal(pincodeStateConflict('641601', ''), false);   // incomplete input is not a conflict
});
t('pincode: India Post state spellings are matched to the site\'s states, and unknown names are left unmatched', () => {
  assert.equal(matchState('Tamil Nadu'), 'Tamil Nadu'); assert.equal(matchState('TAMIL NADU'), 'Tamil Nadu'); assert.equal(matchState('Jammu & Kashmir'), 'Jammu and Kashmir');
  assert.equal(matchState('Andaman & Nicobar Islands'), 'Andaman and Nicobar Islands'); assert.equal(matchState('Dadra & Nagar Haveli'), 'Dadra and Nagar Haveli and Daman and Diu'); assert.equal(matchState('Daman & Diu'), 'Dadra and Nagar Haveli and Daman and Diu');
  assert.equal(matchState('NCT of Delhi'), 'Delhi'); assert.equal(matchState('Delhi'), 'Delhi'); assert.equal(matchState('Orissa'), 'Odisha'); assert.equal(matchState('Uttaranchal'), 'Uttarakhand'); assert.equal(matchState('Pondicherry'), 'Puducherry');
  assert.equal(matchState('Atlantis'), null); assert.equal(matchState(''), null);
});
const po = (Name: string, District: string, State: string) => ({ Name, District, State, Block: 'x', Country: 'India' });
t('pincode: India Post replies are read faithfully: found, not found, and "could not tell" are never confused', () => {
  const ok = parsePostalResponse([{ Status: 'Success', Message: 'Number of pincode(s) found:3', PostOffice: [po('Tiruppur H.O', 'Tiruppur', 'Tamil Nadu'), po('Kumaran Road', 'Tiruppur', 'Tamil Nadu'), po('Odd one', 'Erode', 'Tamil Nadu')] }]);
  assert.deepEqual(ok, { status: 'found', state: 'Tamil Nadu', stateName: 'Tamil Nadu', city: 'Tiruppur', areas: ['Tiruppur H.O', 'Kumaran Road', 'Odd one'] });   // the commonest district wins
  const shout = parsePostalResponse([{ Status: 'Success', PostOffice: [po('X', 'COIMBATORE', 'TAMIL NADU')] }]) as Extract<PinResult, { status: 'found' }>; assert.equal(shout.city, 'Coimbatore'); assert.equal(shout.state, 'Tamil Nadu');
  const strange = parsePostalResponse([{ Status: 'Success', PostOffice: [po('X', 'Somewhere', 'Atlantis')] }]) as Extract<PinResult, { status: 'found' }>; assert.equal(strange.state, null); assert.equal(strange.stateName, 'Atlantis'); assert.equal(strange.city, 'Somewhere');
  assert.deepEqual(parsePostalResponse([{ Message: 'No records found', Status: 'Error', PostOffice: null }]), { status: 'not_found' });
  for (const junk of [null, undefined, [], {}, 'oops', [null], [{ Status: 'Weird' }], [{ Status: 'Success', PostOffice: [{}] }]]) assert.deepEqual(parsePostalResponse(junk), { status: 'unavailable' }, JSON.stringify(junk));
});
const FOUND = (city: string, state: string | null): PinResult => ({ status: 'found', city, state, stateName: state ?? '?', areas: [] });
const none = { city: '', state: '' };
t('pincode: the boxes are filled from a lookup', () => {
  const r = applyPinResult({ city: '', state: '' }, none, FOUND('Tiruppur', 'Tamil Nadu')); assert.deepEqual(r.next, { city: 'Tiruppur', state: 'Tamil Nadu' }); assert.deepEqual(r.memo, { city: 'Tiruppur', state: 'Tamil Nadu' });
});
t('pincode: changing the pincode REPLACES an earlier automatic fill (no stale city or state)', () => {
  const a = applyPinResult({ city: '', state: '' }, none, FOUND('Tiruppur', 'Tamil Nadu'));
  const b = applyPinResult(a.next, a.memo, FOUND('New Delhi', 'Delhi')); assert.deepEqual(b.next, { city: 'New Delhi', state: 'Delhi' });
});
t('pincode: what the customer typed or chose is never overwritten, but empty boxes still fill', () => {
  const typed = applyPinResult({ city: 'Tirupur South', state: '' }, none, FOUND('Tiruppur', 'Tamil Nadu')); assert.deepEqual(typed.next, { city: 'Tirupur South', state: 'Tamil Nadu' }); assert.equal(typed.memo.city, '');
  const chose = applyPinResult({ city: '', state: 'Kerala' }, none, FOUND('Tiruppur', 'Tamil Nadu')); assert.deepEqual(chose.next, { city: 'Tiruppur', state: 'Kerala' });
  // edited after an automatic fill: the edit is theirs from then on
  const a = applyPinResult({ city: '', state: '' }, none, FOUND('Tiruppur', 'Tamil Nadu'));
  const edited = applyPinResult({ city: 'Tiruppur (Avinashi Rd)', state: a.next.state }, a.memo, FOUND('Erode', 'Tamil Nadu')); assert.equal(edited.next.city, 'Tiruppur (Avinashi Rd)'); assert.equal(edited.next.state, 'Tamil Nadu');
});
t('pincode: with no trustworthy answer (incomplete, unknown, or service down) an earlier automatic fill is taken back, the customer\'s own entries stay', () => {
  const a = applyPinResult({ city: '', state: '' }, none, FOUND('Tiruppur', 'Tamil Nadu'));
  for (const r of [null, { status: 'not_found' } as PinResult, { status: 'unavailable' } as PinResult]) { const b = applyPinResult(a.next, a.memo, r); assert.deepEqual(b.next, { city: '', state: '' }); assert.deepEqual(b.memo, { city: '', state: '' }); }
  const own = applyPinResult({ city: 'My town', state: 'Kerala' }, none, { status: 'unavailable' }); assert.deepEqual(own.next, { city: 'My town', state: 'Kerala' });
  const mixed = applyPinResult({ city: 'My town', state: a.next.state }, { city: '', state: 'Tamil Nadu' }, null); assert.deepEqual(mixed.next, { city: 'My town', state: '' });
});
t('pincode: a found pincode whose state name matches none of ours clears a stale state instead of keeping the wrong one', () => {
  const a = applyPinResult({ city: '', state: '' }, none, FOUND('Tiruppur', 'Tamil Nadu')); const b = applyPinResult(a.next, a.memo, FOUND('Somewhere', null)); assert.deepEqual(b.next, { city: 'Somewhere', state: '' });
});

await Promise.all(pending);
console.log(`\n${n} checks passed`);
