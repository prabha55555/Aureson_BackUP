// Moves existing pictures and videos from Supabase Storage to Cloudinary and repoints every database reference to them.
//
//   npm run migrate:media                              dry run: reads your database and reports what it would move. Changes nothing.
//   npm run migrate:media -- --apply --limit=3         moves just 3 files first, to try it
//   npm run migrate:media -- --apply                   moves everything
//   npm run migrate:media -- --rollback=<plan file>    puts every address back as it was (the plan file is printed after --apply)
//   other options: --tables=products,banners   --concurrency=3
//
// Safe by design: nothing is deleted from Supabase; a file that cannot be uploaded keeps its old address; the old value of every
// row is saved in .media-migration/ before the first row is written; running it again skips what is already moved.
// Cloudinary fetches each file straight from its Supabase address, so nothing is downloaded to this computer.
// Needs in .env: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (all modes), CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET (--apply).
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { migrate, rollback, videoUploadParams, type Change, type Db, type Kind, type Row } from '../shared/mediaMigrate';
import { cloudinarySignature } from '../server/cloudinary-sign';

const env: Record<string, string> = {};
for (const file of ['.env', '.env.local']) {
  if (!fs.existsSync(file)) continue;
  for (const l of fs.readFileSync(file, 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, ''); }
}
const get = (k: string) => (process.env[k] || env[k] || '').trim();
const arg = (name: string) => process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? (process.argv.includes(`--${name}`) ? '1' : undefined);
const apply = arg('apply') !== undefined; const rollbackFile = arg('rollback');
const limit = arg('limit') ? Number(arg('limit')) : undefined; const tables = arg('tables')?.split(',').map((s) => s.trim()).filter(Boolean);
const concurrency = arg('concurrency') ? Number(arg('concurrency')) : 3;

const fail = (msg: string): never => { console.error(msg); process.exit(1); };
const url = get('SUPABASE_URL'); const key = get('SUPABASE_SERVICE_ROLE_KEY');
if (!url || !key || /YOUR[-_]/.test(url + key)) fail('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env first. Run: npm run check:env');
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const db: Db = {
  async read(table, columns, idColumn) {
    const out: Row[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from(table).select(columns.join(',')).order(idColumn).range(from, from + 999);
      if (error) throw new Error(error.message);
      out.push(...((data ?? []) as unknown as Row[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    return out;
  },
  async write(table, idColumn, id, patch) {
    const { error } = await sb.from(table).update(patch).eq(idColumn, id);
    if (error) throw new Error(error.message);
  },
};

const dir = '.media-migration';
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

async function main() {
  if (rollbackFile) {
    if (!fs.existsSync(rollbackFile)) fail(`Plan file not found: ${rollbackFile}`);
    const plan = JSON.parse(fs.readFileSync(rollbackFile, 'utf8')) as { changes?: Change[] };
    if (!Array.isArray(plan.changes)) fail('That file has no "changes" list. Use the plan file printed by the --apply run.');
    console.log(`Restoring ${plan.changes!.length} changed values…`);
    const r = await rollback(db, plan.changes!);
    console.log(`Restored ${r.restored} rows.${r.errors.length ? ` ${r.errors.length} failed: ${r.errors.map((e) => `${e.table}/${e.id}: ${e.error}`).join('; ')}` : ''}`);
    process.exit(r.errors.length ? 1 : 0);
  }

  const cloud = get('CLOUDINARY_CLOUD_NAME'); const apiKey = get('CLOUDINARY_API_KEY'); const secret = get('CLOUDINARY_API_SECRET');
  if (apply && (!cloud || !apiKey || !secret)) fail('--apply needs CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in .env.');
  const base = (get('CLOUDINARY_API_BASE') || 'https://api.cloudinary.com').replace(/\/$/, '');   // only changed to point the script at a test server

  /** Cloudinary reads the file from its Supabase address. The public id comes from the old path, so a repeat upload finds the same asset. */
  async function upload(source: string, kind: Kind, publicId: string): Promise<string> {
    const params: Record<string, string | number> = { overwrite: 'false', public_id: publicId, timestamp: Math.floor(Date.now() / 1000), ...(kind === 'video' ? videoUploadParams() : {}) };
    const form = new FormData();
    form.append('file', source); form.append('api_key', apiKey); form.append('signature', cloudinarySignature(params, secret));
    for (const [k, v] of Object.entries(params)) form.append(k, String(v));
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(`${base}/v1_1/${cloud}/${kind}/upload`, { method: 'POST', body: form }).catch((e: Error) => { throw new Error(`network: ${e.message}`); });
      const out = (await res.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null;
      if (res.ok && out?.secure_url) return out.secure_url;
      if ((res.status === 429 || res.status >= 500) && attempt < 3) { await new Promise((r) => setTimeout(r, 1500 * attempt)); continue; }
      throw new Error(out?.error?.message ?? `HTTP ${res.status}`);
    }
  }

  console.log(apply ? 'MIGRATING (writes to Cloudinary and to your database)\n' : 'DRY RUN (reads only; nothing is uploaded or changed)\n');
  let planFile = '';
  const rep = await migrate(db, {
    apply, limit, tables, concurrency, log: (l) => console.log(l), upload,
    beforeWrite: (plan) => {
      fs.mkdirSync(dir, { recursive: true }); planFile = path.join(dir, `plan-${stamp()}.json`);
      fs.writeFileSync(planFile, JSON.stringify({ createdAt: new Date().toISOString(), map: plan.map, changes: plan.changes }, null, 1));
      console.log(`\nSaved the plan (old values, for rollback): ${planFile}`);
    },
  });

  console.log(`\nTables read: ${rep.tablesRead.join(', ')}${rep.tablesSkipped.length ? `   (skipped, not there yet: ${rep.tablesSkipped.join(', ')})` : ''}`);
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  console.log(`Found ${n(rep.references, 'reference', 'references')} to ${n(rep.files.image + rep.files.video, 'Supabase file', 'Supabase files')} (${n(rep.files.image, 'picture', 'pictures')}, ${n(rep.files.video, 'video', 'videos')}).`);
  if (rep.skipped.length) { console.log(`Left on Supabase (${rep.skipped.length}):`); for (const s of rep.skipped.slice(0, 10)) console.log(`  ${s.url}\n    ${s.reason}`); if (rep.skipped.length > 10) console.log(`  …and ${rep.skipped.length - 10} more`); }
  if (!apply) {
    console.log('\nNothing was changed. To try it on a few files first:  npm run migrate:media -- --apply --limit=3\nTo move everything:                                    npm run migrate:media -- --apply');
    return;
  }
  console.log(`\nUploaded ${rep.uploaded} files to Cloudinary. ${rep.failed.length} could not be uploaded (their old addresses are unchanged).`);
  for (const f of rep.failed) console.log(`  FAILED ${f.url}\n    ${f.error}`);
  const rows = new Set(rep.changes.map((c) => `${c.table}/${c.id}`)).size;
  console.log(`Updated ${rows} database rows (${rep.changes.length} values).${rep.writeErrors.length ? ` ${rep.writeErrors.length} rows could not be written: ${rep.writeErrors.map((e) => `${e.table}/${e.id}: ${e.error}`).join('; ')}` : ''}`);
  console.log('\nThe files on Supabase were NOT deleted, so every old address still works. Check the site, and delete them from Supabase Storage only when you are happy.');
  if (planFile) console.log(`To undo:  npm run migrate:media -- --rollback=${planFile}`);
  if (rep.failed.length || rep.writeErrors.length) process.exit(1);
}
main().catch((e) => { console.error('Failed:', (e as Error).message || e); process.exit(1); });
