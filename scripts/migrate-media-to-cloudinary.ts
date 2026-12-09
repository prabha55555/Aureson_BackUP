// npm run migrate:media            -> DRY RUN: lists what would move and how big it is. Changes nothing.
// npm run migrate:media -- --apply -> copies the pictures and videos from Supabase storage to Cloudinary, then points the
//                                     database at the new addresses.
// Options: --include-reviews also moves review photos and videos (customer uploads; left alone by default).
//
// Needs in .env (on your own computer): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET.
// Safe by design: the Supabase files are NEVER deleted (delete them yourself once you have checked the site); every new address
// is checked before the database is changed; running it twice is harmless (same file = same Cloudinary name); the old -> new
// list is saved to media-migration-map.json. It never prints a key.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { VIDEO_TX } from '../shared/media';

const env: Record<string, string> = {};
for (const file of ['.env', '.env.local']) {
  if (!fs.existsSync(file)) continue;
  for (const l of fs.readFileSync(file, 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, ''); }
}
const get = (n: string) => (env[n] || process.env[n] || '').trim();
const APPLY = process.argv.includes('--apply'); const REVIEWS = process.argv.includes('--include-reviews');
const SUPA = get('SUPABASE_URL').replace(/\/$/, ''); const KEY = get('SUPABASE_SERVICE_ROLE_KEY');
const CLOUD = get('CLOUDINARY_CLOUD_NAME'); const CKEY = get('CLOUDINARY_API_KEY'); const CSEC = get('CLOUDINARY_API_SECRET');
const missing = [['SUPABASE_URL', SUPA], ['SUPABASE_SERVICE_ROLE_KEY', KEY], ...(APPLY ? [['CLOUDINARY_CLOUD_NAME', CLOUD], ['CLOUDINARY_API_KEY', CKEY], ['CLOUDINARY_API_SECRET', CSEC]] : [])].filter(([, v]) => !v).map(([k]) => k);
if (missing.length) { console.error(`Set these in .env first (names only, never paste them anywhere): ${missing.join(', ')}`); process.exit(1); }
const db = createClient(SUPA, KEY, { auth: { persistSession: false } });

// where media links live: table, key column, single-value columns, list columns
const TARGETS: { table: string; key: string; cols: string[]; lists?: string[] }[] = [
  { table: 'products', key: 'id', cols: [], lists: ['image_urls', 'spin_images'] },
  { table: 'categories', key: 'id', cols: ['image_url'] },
  { table: 'banners', key: 'id', cols: ['desktop_url', 'mobile_url'] },
  { table: 'site_videos', key: 'id', cols: ['video_url', 'poster_url'] },
  { table: 'site_content', key: 'key', cols: ['value'] },
  ...(REVIEWS ? [{ table: 'reviews', key: 'id', cols: ['photo_url', 'video_url'] }] : []),
];
const BUCKETS = ['site-media', 'product-images', 'product-media', ...(REVIEWS ? ['review-media'] : [])];
const RE = new RegExp(`${SUPA.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/storage/v1/object/public/(${BUCKETS.join('|')})/([^\\s"'<>)]+)`, 'g');
const VIDEO = /\.(mp4|webm|mov|m4v)$/i; const IMAGE = /\.(jpe?g|png|webp|avif|gif)$/i;   // not .glb (3D models), .svg or .pdf: those stay on Supabase

type Found = { url: string; bucket: string; file: string; where: Set<string> };
const found = new Map<string, Found>();
const note = (text: string | null | undefined, where: string) => {
  if (!text) return; for (const m of text.matchAll(RE)) {
    if (!VIDEO.test(m[2]) && !IMAGE.test(m[2])) continue;
    const f = found.get(m[0]) ?? { url: m[0], bucket: m[1], file: m[2], where: new Set() }; f.where.add(where); found.set(m[0], f);
  }
};

async function scan() {
  const rows: Record<string, any[]> = {};
  for (const t of TARGETS) {
    const { data, error } = await db.from(t.table).select([t.key, ...t.cols, ...(t.lists ?? [])].join(','));
    if (error) { console.error(`Could not read ${t.table}: ${error.message}`); process.exit(1); }
    rows[t.table] = data ?? [];
    for (const r of rows[t.table]) { for (const c of t.cols) note(r[c], `${t.table}.${c}`); for (const c of t.lists ?? []) for (const u of r[c] ?? []) note(u, `${t.table}.${c}`); }
  }
  return rows;
}

const sign = (p: Record<string, string>) => crypto.createHash('sha1').update(Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join('&') + CSEC).digest('hex');
async function toCloudinary(f: Found): Promise<string> {
  const kind = VIDEO.test(f.file) ? 'video' : 'image';
  const p: Record<string, string> = { overwrite: 'false', public_id: `aureson/${f.bucket}-${f.file.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '_')}`, timestamp: String(Math.floor(Date.now() / 1000)) };
  if (kind === 'video') { p.eager = VIDEO_TX; p.eager_async = 'true'; }
  const form = new FormData(); form.append('file', f.url); form.append('api_key', CKEY); form.append('signature', sign(p));
  for (const [k, v] of Object.entries(p)) form.append(k, v);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD}/${kind}/upload`, { method: 'POST', body: form });
  const out = (await res.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null;
  if (!res.ok || !out?.secure_url) throw new Error(out?.error?.message ?? `HTTP ${res.status}`);
  return out.secure_url;
}
const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;

async function main() {
  console.log(APPLY ? 'APPLY mode: copying to Cloudinary and updating the database.\n' : 'DRY RUN: nothing will be changed. Add  -- --apply  to do it.\n');
  const rows = await scan();
  const list = [...found.values()];
  if (list.length === 0) { console.log('Nothing to move: no Supabase storage pictures or videos are linked in the database.'); return; }
  let total = 0;
  for (const f of list) {
    const r = await fetch(f.url, { method: 'HEAD' }).catch(() => null); const size = Number(r?.headers.get('content-length') ?? 0); total += size;
    console.log(`${(VIDEO.test(f.file) ? 'video' : 'image').padEnd(5)} ${mb(size).padStart(9)}  ${f.bucket}/${f.file.slice(0, 40)}  <- ${[...f.where].join(', ')}`);
  }
  console.log(`\n${list.length} files, ${mb(total)} in total.`);
  if (!APPLY) return;

  const map: Record<string, string> = {}; let failed = 0;
  for (const f of list) {
    try {
      const to = await toCloudinary(f);
      const check = await fetch(to, { method: 'HEAD' });
      if (!check.ok) throw new Error(`new address answers ${check.status}`);
      map[f.url] = to; console.log(`moved  ${f.bucket}/${f.file.slice(0, 40)}`);
    } catch (e) { failed++; console.log(`SKIPPED ${f.bucket}/${f.file.slice(0, 40)}: ${(e as Error).message} (left on Supabase)`); }
  }
  fs.writeFileSync('media-migration-map.json', JSON.stringify(map, null, 2));
  const swap = (s: string | null) => (s ? s.replace(RE, (m) => map[m] ?? m) : s);
  let changed = 0;
  for (const t of TARGETS) for (const r of rows[t.table]) {
    const patch: Record<string, unknown> = {};
    for (const c of t.cols) { const n = swap(r[c]); if (n !== r[c]) patch[c] = n; }
    for (const c of t.lists ?? []) { const n = (r[c] ?? []).map((u: string) => swap(u)); if (JSON.stringify(n) !== JSON.stringify(r[c] ?? [])) patch[c] = n; }
    if (!Object.keys(patch).length) continue;
    const { error } = await db.from(t.table).update(patch).eq(t.key, r[t.key]);
    if (error) { failed++; console.log(`could not update ${t.table} ${r[t.key]}: ${error.message}`); } else changed++;
  }
  console.log(`\nDone: ${Object.keys(map).length} files moved, ${changed} database rows updated, ${failed} problems. The old -> new list is in media-migration-map.json.`);
  console.log('The Supabase originals were NOT deleted. Check the website, then delete them in Supabase Storage to free the space.');
}
main().catch((e) => { console.error('Stopped:', (e as Error).message); process.exit(1); });
