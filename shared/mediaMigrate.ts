// Moves the site's pictures and videos from Supabase Storage to Cloudinary and repoints every database reference, without ever
// losing one. Used by `npm run migrate:media` (scripts/migrate-media.ts), which supplies the real database and the real upload;
// the tests supply in-memory fakes. Nothing here touches the network or the file system.
//
// Safety rules, in the order they matter:
//   1. A dry run (the default) only reads and reports.
//   2. A file that cannot be uploaded keeps its old address, so nothing breaks; it is listed in the report.
//   3. Every row's old value is kept in the plan before any row is written, so a rollback can put each one back exactly.
//   4. Supabase files are never deleted. The old addresses keep working until you delete the files yourself.
//   5. Running it again is safe: addresses already on Cloudinary are left alone, and an upload whose public id exists is reused.

import { VIDEO_TX } from './media';

export type Kind = 'image' | 'video';
export interface Target { table: string; id: string; columns: string[]; /** the table may not exist yet (a later migration): then it is skipped, not an error */ optional?: boolean }
/** Every place the site stores a picture or video address. 3D models (.glb) are left on Supabase on purpose. */
export const TARGETS: Target[] = [
  { table: 'products', id: 'id', columns: ['image_urls', 'spin_images'] },
  { table: 'categories', id: 'id', columns: ['image_url'] },
  { table: 'banners', id: 'id', columns: ['desktop_url', 'mobile_url'] },
  { table: 'site_videos', id: 'id', columns: ['video_url', 'poster_url'] },
  { table: 'reviews', id: 'id', columns: ['photo_url', 'video_url'] },
  { table: 'site_content', id: 'key', columns: ['value'] },   // text values; some hold JSON with addresses inside (Instagram posts)
  { table: 'garment_info', id: 'id', columns: ['images'], optional: true },
];

/** A Supabase public storage address: <project>.supabase.co/storage/v1/object/public/<bucket>/<path>. Also matches a custom domain on the same path. */
const MARK = '/storage/v1/object/public/';
const URL_RE = /https?:\/\/[^\s"'<>\\),]+\/storage\/v1\/object\/public\/[^\s"'<>\\),]+/g;

export function parseSupabaseUrl(url: string): { bucket: string; path: string } | null {
  const i = url.indexOf(MARK); if (i < 0 || !/^https?:\/\//.test(url)) return null;
  const rest = url.slice(i + MARK.length).split(/[?#]/)[0]; const slash = rest.indexOf('/');
  if (slash < 1 || slash === rest.length - 1) return null;
  let path = rest.slice(slash + 1); try { path = decodeURIComponent(path); } catch { /* keep as is */ }
  return { bucket: rest.slice(0, slash), path };
}
export const isSupabaseMedia = (url: string | null | undefined): boolean => !!url && parseSupabaseUrl(url) !== null;

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v']);
/** image or video by file extension; null for anything else (3D models, SVG, PDF), which stays where it is. */
export function mediaKind(path: string): Kind | null {
  const ext = path.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_EXT.has(ext) ? 'image' : VIDEO_EXT.has(ext) ? 'video' : null;
}
/** The Cloudinary public id for a Supabase file. Derived from where the file was, so the same file always gets the same id (that is what makes a re-run safe). */
export function publicIdFor(bucket: string, path: string): string {
  const stem = path.replace(/\.[a-z0-9]+$/i, '').split('/').filter(Boolean).map((s) => s.replace(/[^A-Za-z0-9_\-.]/g, '_')).join('/');
  return `aureson/migrated/${bucket.replace(/[^A-Za-z0-9_-]/g, '_')}/${stem}`;
}

/** Every Supabase storage address inside a piece of text (a plain address, or JSON that contains some). */
export const urlsIn = (text: string): string[] => text.match(URL_RE) ?? [];

type Value = unknown;
/** All Supabase addresses in a column value: a string, a list of strings, or nothing. */
export function collectUrls(v: Value): string[] {
  if (typeof v === 'string') return urlsIn(v);
  if (Array.isArray(v)) return v.flatMap((x) => (typeof x === 'string' ? urlsIn(x) : []));
  return [];
}
/** The column value with every address that has a new one replaced. Returns the same value (not a copy) when nothing changed. */
export function replaceUrls(v: Value, map: Record<string, string>): Value {
  const one = (s: string) => s.replace(URL_RE, (u) => map[u] ?? u);
  if (typeof v === 'string') { const r = one(v); return r === v ? v : r; }
  if (Array.isArray(v)) { let changed = false; const out = v.map((x) => { if (typeof x !== 'string') return x; const r = one(x); if (r !== x) changed = true; return r; }); return changed ? out : v; }
  return v;
}

export type Row = Record<string, unknown>;
export interface Change { table: string; idColumn: string; id: string; column: string; before: Value; after: Value }
export interface Db {
  read(table: string, columns: string[], idColumn: string): Promise<Row[]>;
  write(table: string, idColumn: string, id: string, patch: Record<string, Value>): Promise<void>;
}
export interface Plan { map: Record<string, string>; changes: Change[] }
export interface Report {
  applied: boolean; tablesRead: string[]; tablesSkipped: string[]; rows: number;
  references: number; files: { image: number; video: number }; skipped: { url: string; reason: string }[];
  uploaded: number; failed: { url: string; error: string }[]; changes: Change[]; writeErrors: { table: string; id: string; error: string }[]; map: Record<string, string>;
}
export interface Options {
  apply: boolean; limit?: number; tables?: string[]; concurrency?: number; log?: (line: string) => void;
  /** Uploads one file and returns its new https address. Throws when it cannot. */
  upload: (sourceUrl: string, kind: Kind, publicId: string) => Promise<string>;
  /** Called with the full plan (old values included) after the uploads and BEFORE the first row is written. The CLI saves it to disk here. */
  beforeWrite?: (plan: Plan) => void | Promise<void>;
}

export async function migrate(db: Db, o: Options): Promise<Report> {
  const log = o.log ?? (() => undefined);
  const rep: Report = { applied: o.apply, tablesRead: [], tablesSkipped: [], rows: 0, references: 0, files: { image: 0, video: 0 }, skipped: [], uploaded: 0, failed: [], changes: [], writeErrors: [], map: {} };
  const targets = TARGETS.filter((t) => !o.tables?.length || o.tables.includes(t.table));

  // 1. read every table and collect the Supabase addresses
  const data: { t: Target; rows: Row[] }[] = []; const found = new Map<string, { kind: Kind; bucket: string; path: string }>(); const seenIds = new Map<string, string>();
  for (const t of targets) {
    let rows: Row[];
    try { rows = await db.read(t.table, [t.id, ...t.columns], t.id); } catch (e) {
      if (t.optional) { rep.tablesSkipped.push(t.table); log(`  ${t.table}: not there yet, skipped`); continue; }
      throw new Error(`Could not read ${t.table}: ${(e as Error).message}`);
    }
    rep.tablesRead.push(t.table); rep.rows += rows.length; data.push({ t, rows });
    for (const r of rows) for (const c of t.columns) for (const u of collectUrls(r[c])) {
      rep.references++;
      if (found.has(u) || rep.skipped.some((s) => s.url === u)) continue;
      const p = parseSupabaseUrl(u)!; const kind = mediaKind(p.path);
      if (!kind) { rep.skipped.push({ url: u, reason: 'not a picture or video (left on Supabase)' }); continue; }
      const pid = publicIdFor(p.bucket, p.path); const other = seenIds.get(pid);
      if (other && other !== `${p.bucket}/${p.path}`) { rep.skipped.push({ url: u, reason: `its Cloudinary name would clash with ${other}; left on Supabase` }); continue; }
      seenIds.set(pid, `${p.bucket}/${p.path}`); found.set(u, { kind, ...p });
    }
    log(`  ${t.table}: ${rows.length} rows`);
  }
  for (const f of found.values()) rep.files[f.kind]++;
  if (!o.apply) return rep;

  // 2. upload (a few at a time); a failure leaves that file where it is
  const queue = [...found.entries()].slice(0, o.limit ?? Infinity);
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const [url, f] = item;
      try { rep.map[url] = await o.upload(url, f.kind, publicIdFor(f.bucket, f.path)); rep.uploaded++; log(`  ok   ${f.bucket}/${f.path}`); }
      catch (e) { rep.failed.push({ url, error: (e as Error).message }); log(`  FAIL ${f.bucket}/${f.path}: ${(e as Error).message}`); }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, o.concurrency ?? 3) }, worker));

  // 3. plan every changed row, keep the old values, then write
  const perRow: { t: Target; id: string; patch: Record<string, Value> }[] = [];
  for (const { t, rows } of data) for (const r of rows) {
    const patch: Record<string, Value> = {};
    for (const c of t.columns) { const next = replaceUrls(r[c], rep.map); if (next !== r[c]) { patch[c] = next; rep.changes.push({ table: t.table, idColumn: t.id, id: String(r[t.id]), column: c, before: r[c], after: next }); } }
    if (Object.keys(patch).length) perRow.push({ t, id: String(r[t.id]), patch });
  }
  await o.beforeWrite?.({ map: rep.map, changes: rep.changes });
  for (const p of perRow) {
    try { await db.write(p.t.table, p.t.id, p.id, p.patch); } catch (e) { rep.writeErrors.push({ table: p.t.table, id: p.id, error: (e as Error).message }); }
  }
  return rep;
}

/** Puts every changed column back to the value it had before the migration (from the saved plan). */
export async function rollback(db: Db, changes: Change[]): Promise<{ restored: number; errors: { table: string; id: string; error: string }[] }> {
  const rows = new Map<string, { table: string; idColumn: string; id: string; patch: Record<string, Value> }>();
  for (const c of changes) { const k = `${c.table}\u0000${c.id}`; const r = rows.get(k) ?? { table: c.table, idColumn: c.idColumn, id: c.id, patch: {} }; r.patch[c.column] = c.before; rows.set(k, r); }
  let restored = 0; const errors: { table: string; id: string; error: string }[] = [];
  for (const r of rows.values()) { try { await db.write(r.table, r.idColumn, r.id, r.patch); restored++; } catch (e) { errors.push({ table: r.table, id: r.id, error: (e as Error).message }); } }
  return { restored, errors };
}

/** The extra upload settings a video needs: the light H.264 version is prepared straight away, as the admin upload does. */
export const videoUploadParams = (): Record<string, string> => ({ eager: VIDEO_TX, eager_async: 'true' });
