import Select from '../../components/Select';
import { useEffect, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Category } from '../../lib/types';
import { slugify } from '../../lib/format';
import { uploadPublic } from '../../lib/upload';
import { imgUrl } from '../../../shared/media';
import { MediaField } from './AdminKit';

const blank = { name: '', slug: '', body_part: 'upper', image_url: '', sort_order: '100' };

/** Upload, replace or remove the picture shown on this category's "Shop by garment" tile on the home page. */
function TileImage({ cat, onChange, onError }: { cat: Category; onChange: (url: string | null) => void; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try { onChange(await uploadPublic('site-media', f)); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-2">
      {cat.image_url
        ? <img src={imgUrl(cat.image_url, 120)} alt="" className="h-12 w-12 rounded-lg bg-cement-100 object-cover" />
        : <span className="grid h-12 w-12 place-items-center rounded-lg bg-cement-100 text-center text-[10px] leading-tight text-ink-400">No image</span>}
      <label className="btn btn-ghost btn-sm cursor-pointer"><Upload size={14} /> {busy ? 'Uploading…' : cat.image_url ? 'Change' : 'Upload'}
        <input type="file" accept="image/*" className="sr-only" aria-label={`Image for ${cat.name}`} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {cat.image_url && <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => onChange(null)}>Remove</button>}
    </div>
  );
}
export default function AdminCategories() {
  const [rows, setRows] = useState<Category[]>([]); const [d, setD] = useState(blank); const [err, setErr] = useState('');
  const load = () => supabase.from('categories').select('*').order('sort_order').then(({ data }) => setRows((data ?? []) as Category[]));
  useEffect(() => { load(); }, []);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    const { error } = await supabase.from('categories').insert({ name: d.name.trim(), slug: slugify(d.slug || d.name), body_part: d.body_part, image_url: d.image_url || null, sort_order: Number(d.sort_order) || 0 });
    if (error) setErr(error.message); else { setD(blank); load(); }
  };
  const upd = async (id: string, patch: Partial<Category>) => { setErr(''); const { error } = await supabase.from('categories').update(patch).eq('id', id); if (error) setErr(error.message); load(); };
  return (
    <div><h1 className="h-display text-3xl">Categories</h1>
      <p className="text-sm text-ink-500">Each category belongs to Upper body (tops) or Lower body (shorts, tracks). These power the shop filters, the two home boxes and the "Shop by garment" tiles on the home page. Use <strong>Upload</strong> on a category below to set or change its tile picture, <strong>Order</strong> to arrange the tiles, and <strong>Hide</strong> to take one off the home page.</p>
      <form onSubmit={add} className="glass mt-5 grid gap-4 rounded-2xl p-5 sm:grid-cols-2">
        <div><label className="label" htmlFor="admincategories-f1">Name *</label><input id="admincategories-f1" required className="field" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></div>
        <div><label className="label" htmlFor="admincategories-f2">Body part</label><Select id="admincategories-f2" className="field" value={d.body_part} onChange={(e) => setD({ ...d, body_part: e.target.value })}><option value="upper">Upper body</option><option value="lower">Lower body</option></Select></div>
        <div><label className="label" htmlFor="admincategories-f3">URL slug</label><input id="admincategories-f3" className="field" placeholder={slugify(d.name)} value={d.slug} onChange={(e) => setD({ ...d, slug: e.target.value })} /></div>
        <div><label className="label" htmlFor="admincategories-f4">Order</label><input id="admincategories-f4" type="number" className="field" value={d.sort_order} onChange={(e) => setD({ ...d, sort_order: e.target.value })} /></div>
        <div className="sm:col-span-2"><MediaField label="Image (optional)" value={d.image_url} onChange={(v) => setD({ ...d, image_url: v })} hint='Shown on the "Shop by garment" tile on the home page. A square picture (about 800 × 800) works best.' /></div>
        <div className="sm:col-span-2"><button className="btn btn-primary">Add category</button></div>
      </form>
      {err && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}
      <div className="mt-6 space-y-2">{rows.map((c) => (
        <div key={c.id} className="glass flex flex-wrap items-center gap-3 rounded-2xl p-3">
          <TileImage cat={c} onChange={(url) => upd(c.id, { image_url: url })} onError={setErr} />
          <input className="field !w-48 !py-2" aria-label="Name" defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && upd(c.id, { name: e.target.value.trim() })} />
          <Select className="field !w-36 !py-2" aria-label="Body part" value={c.body_part ?? 'upper'} onChange={(e) => upd(c.id, { body_part: e.target.value as 'upper' | 'lower' })}><option value="upper">Upper</option><option value="lower">Lower</option></Select>
          <input type="number" aria-label="Order" className="field !w-20 !py-2" defaultValue={c.sort_order} onBlur={(e) => Number(e.target.value) !== c.sort_order && upd(c.id, { sort_order: Number(e.target.value) })} />
          <span className="text-xs text-ink-400">/{c.slug}</span>
          <button className="btn btn-ghost btn-sm ml-auto" onClick={() => upd(c.id, { is_active: !c.is_active })}>{c.is_active ? 'Hide' : 'Show'}</button>
          <button className="btn btn-dark btn-sm !px-3" aria-label={`Delete ${c.name}`} onClick={async () => { if (confirm(`Delete "${c.name}"? Products in it become uncategorised.`)) { const { error } = await supabase.from('categories').delete().eq('id', c.id); if (error) setErr(error.message); load(); } }}><Trash2 size={14} /></button>
        </div>))}</div>
    </div>
  );
}
