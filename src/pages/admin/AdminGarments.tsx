import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ExternalLink, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Category, GarmentInfo } from '../../lib/types';
import { cleanGarmentInfo } from '../../lib/garments';
import { uploadPublic } from '../../lib/upload';
import { imgUrl } from '../../../shared/media';

/*
 * Admin > Garment pages. One page per category: what the Services page shows above "Bulk orders" when a visitor picks that
 * garment on the home page. Leave a page unwritten (or any part of it empty) and the site builds that part from the garment's products.
 */
interface Draft {
  category_id: string; headline: string; intro: string; images: string[]; price_from: string;
  specs: { label: string; value: string }[]; benefits: { title: string; text: string }[]; features: { title: string; text: string }[];
  customisation: string; use_cases: string; is_active: boolean;
}
const lines = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);
const blank = (category_id: string): Draft => ({ category_id, headline: '', intro: '', images: [], price_from: '', specs: [], benefits: [], features: [], customisation: '', use_cases: '', is_active: true });
const fromInfo = (i: GarmentInfo): Draft => ({ category_id: i.category_id, headline: i.headline ?? '', intro: i.intro ?? '', images: i.images, price_from: i.price_from ? String(i.price_from) : '', specs: i.specs, benefits: i.benefits, features: i.features, customisation: i.customisation.join('\n'), use_cases: i.use_cases.join('\n'), is_active: i.is_active });
const MISSING = 'The garment_info table does not exist yet. Open the Supabase SQL Editor and run supabase/migrations/014_garment_info.sql (or paste the whole supabase/setup_all.sql), then reload this page.';
const isMissingTable = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /garment_info/.test(e.message ?? '') && /(does not exist|schema cache)/.test(e.message ?? ''));

/** An editable list of two-box rows (label/value, title/text) that can be reordered and removed. */
function PairList<A extends string, B extends string>({ title, hint, rows, keys, labels, area, add, onChange }: {
  title: string; hint?: string; rows: Record<A | B, string>[]; keys: [A, B]; labels: [string, string]; area?: boolean; add: string; onChange: (rows: Record<A | B, string>[]) => void;
}) {
  const [a, b] = keys;
  const patch = (i: number, k: A | B, v: string) => onChange(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= rows.length) return; const c = [...rows]; [c[i], c[j]] = [c[j], c[i]]; onChange(c); };
  return (
    <div className="sm:col-span-2">
      <div className="flex items-center justify-between"><label className="label !mb-0">{title}</label><button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([...rows, { [a]: '', [b]: '' } as Record<A | B, string>])}><Plus size={14} /> {add}</button></div>
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
      <div className="mt-2 space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_auto] items-start gap-2 rounded-2xl border border-ink/10 bg-white p-2.5 sm:grid-cols-[1fr_1.4fr_auto]">
            <input aria-label={labels[0]} placeholder={labels[0]} className="field !px-3 !py-2" value={r[a]} onChange={(e) => patch(i, a, e.target.value)} />
            {area ? <textarea aria-label={labels[1]} placeholder={labels[1]} rows={2} className="field order-last col-span-2 !px-3 !py-2 sm:order-none sm:col-span-1" value={r[b]} onChange={(e) => patch(i, b, e.target.value)} />
              : <input aria-label={labels[1]} placeholder={labels[1]} className="field order-last col-span-2 !px-3 !py-2 sm:order-none sm:col-span-1" value={r[b]} onChange={(e) => patch(i, b, e.target.value)} />}
            <div className="flex items-center">
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="p-2 text-ink-400 hover:text-ink disabled:opacity-30"><ArrowUp size={15} /></button>
              <button type="button" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="p-2 text-ink-400 hover:text-ink disabled:opacity-30"><ArrowDown size={15} /></button>
              <button type="button" aria-label="Remove row" onClick={() => onChange(rows.filter((_, n) => n !== i))} className="p-2 text-ink-400 hover:text-brand-600"><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
        {rows.length === 0 && <p className="rounded-2xl bg-cement-100 p-3 text-xs text-ink-500">None yet.</p>}
      </div>
    </div>
  );
}

export default function AdminGarments() {
  const [cats, setCats] = useState<Category[]>([]); const [infos, setInfos] = useState<Record<string, GarmentInfo>>({});
  const [d, setD] = useState<Draft | null>(null); const [existing, setExisting] = useState(false);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const [uploading, setUploading] = useState(false); const [missing, setMissing] = useState(false);
  const [url, setUrl] = useState('');

  const load = async () => {
    const [c, g] = await Promise.all([supabase.from('categories').select('*').order('sort_order'), supabase.from('garment_info').select('*')]);
    setCats((c.data ?? []) as Category[]);
    if (isMissingTable(g.error)) { setMissing(true); setInfos({}); return; }
    setMissing(false);
    setInfos(Object.fromEntries(((g.data ?? []) as Record<string, unknown>[]).map((r) => { const i = cleanGarmentInfo(r); return [i.category_id, i]; })));
  };
  useEffect(() => { void load(); }, []);

  const open = (c: Category) => { setErr(''); setMsg(''); setUrl(''); const i = infos[c.id]; setExisting(!!i); setD(i ? fromInfo(i) : blank(c.id)); };
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => (x ? { ...x, [k]: v } : x));
  const cat = d ? cats.find((c) => c.id === d.category_id) : undefined;

  const upload = async (files: FileList | null) => {
    if (!files || !d) return; setErr(''); setUploading(true);
    try { const urls: string[] = []; for (const f of Array.from(files)) urls.push(await uploadPublic('site-media', f)); setD((x) => x && { ...x, images: [...x.images, ...urls] }); } catch (ex) { setErr('Image upload failed: ' + (ex as Error).message); } finally { setUploading(false); }
  };
  const addUrl = () => { const u = url.trim(); if (!/^https?:\/\//i.test(u)) { setErr('Paste a full image address that starts with https://'); return; } setErr(''); set('images', [...(d?.images ?? []), u]); setUrl(''); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!d) return; setErr(''); setBusy(true);
    const price = Number(d.price_from);
    const body = {
      category_id: d.category_id, headline: d.headline.trim() || null, intro: d.intro.trim() || null, images: d.images, price_from: d.price_from && price > 0 ? price : null,
      specs: d.specs.map((r) => ({ label: r.label.trim(), value: r.value.trim() })).filter((r) => r.label && r.value),
      benefits: d.benefits.map((r) => ({ title: r.title.trim(), text: r.text.trim() })).filter((r) => r.title || r.text),
      features: d.features.map((r) => ({ title: r.title.trim(), text: r.text.trim() })).filter((r) => r.title || r.text),
      customisation: lines(d.customisation), use_cases: lines(d.use_cases), is_active: d.is_active,
    };
    const { error } = await supabase.from('garment_info').upsert(body, { onConflict: 'category_id' });
    setBusy(false);
    if (error) { setErr(isMissingTable(error) ? MISSING : error.message); return; }
    setD(null); setMsg(`Saved. The ${cats.find((c) => c.id === d.category_id)?.name ?? 'garment'} page is live on the Services page.`); void load();
  };
  const remove = async () => {
    if (!d || !confirm('Delete this written page? The site will build it from the products again.')) return;
    const { error } = await supabase.from('garment_info').delete().eq('category_id', d.category_id);
    if (error) { setErr(error.message); return; }
    setD(null); setMsg('Deleted. That garment now shows the automatic page.'); void load();
  };

  return (
    <div>
      <h1 className="h-display text-3xl">Garment pages</h1>
      <p className="text-sm text-ink-500">When a visitor picks a garment under <strong>Shop by garment</strong> on the home page, the <strong>Services</strong> page opens with that garment's information above the Bulk orders section. Write it here: headline, introduction, photos, specifications, benefits, feature cards, customisation methods and uses. Anything you leave empty is built from the garment's products (fabric, GSM, sizes, colours, price) or left out, so a garment never shows an empty page.</p>
      {missing && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{MISSING}</p>}
      {msg && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</p>}

      <div className="mt-6 space-y-2">
        {cats.map((c) => {
          const i = infos[c.id];
          return (
            <div key={c.id} className="glass flex flex-wrap items-center gap-3 rounded-2xl p-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-cement-100 text-[10px] leading-tight text-ink-400">{(i?.images[0] || c.image_url) ? <img src={imgUrl(i?.images[0] || c.image_url, 120)} alt="" className="h-full w-full object-cover" /> : 'No image'}</span>
              <div className="min-w-0 flex-1"><p className="font-semibold">{c.name}</p><p className="text-xs text-ink-500">{c.body_part === 'lower' ? 'Lower body' : 'Upper body'} · /{c.slug}{!c.is_active && ' · hidden from the home page'}</p></div>
              <span className={`chip ${i ? (i.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800') : 'bg-ink/10 text-ink-600'}`}>{i ? (i.is_active ? 'Page written' : 'Hidden') : 'Automatic'}</span>
              <a href={`/services?garment=${encodeURIComponent(c.slug)}`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm"><ExternalLink size={14} /> View</a>
              <button type="button" className="btn btn-dark btn-sm" disabled={missing} onClick={() => open(c)}>{i ? 'Edit' : 'Write page'}</button>
            </div>
          );
        })}
        {cats.length === 0 && <p className="text-sm text-ink-500">No categories yet. Add them under Categories first.</p>}
      </div>

      <AnimatePresence>
        {d && (
          <motion.div className="fixed inset-0 z-50 overflow-y-auto bg-ink/60 p-3 backdrop-blur-sm sm:p-8" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.form onSubmit={save} role="dialog" aria-modal="true" aria-label="Garment page editor" className="glass mx-auto max-w-3xl rounded-3xl p-5 sm:p-8" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }}>
              <div className="flex items-center justify-between"><h2 className="font-display text-xl font-semibold">{cat?.name} page</h2><button type="button" onClick={() => setD(null)} aria-label="Close"><X /></button></div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><label className="label" htmlFor="ag-h">Headline</label><input id="ag-h" className="field" maxLength={120} placeholder={`${cat?.name} for teams, brands and everyday wear`} value={d.headline} onChange={(e) => set('headline', e.target.value)} /><p className="mt-1 text-xs text-ink-500">The big line beside the photos. Blank shows “{cat?.name}, made in Tiruppur”.</p></div>
                <div className="sm:col-span-2"><label className="label" htmlFor="ag-i">Introduction</label><textarea id="ag-i" rows={4} maxLength={1200} className="field" value={d.intro} onChange={(e) => set('intro', e.target.value)} /></div>
                <div><label className="label" htmlFor="ag-p">Starting price (₹, optional)</label><input id="ag-p" type="number" min={0} step="1" className="field" value={d.price_from} onChange={(e) => set('price_from', e.target.value)} /><p className="mt-1 text-xs text-ink-500">Blank uses the lowest price among its products.</p></div>
                <label className="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" checked={d.is_active} onChange={(e) => set('is_active', e.target.checked)} /> Show this page on the website</label>

                <div className="sm:col-span-2">
                  <label className="label" htmlFor="ag-img">Photos (the first one is the main photo)</label>
                  <input id="ag-img" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple className="field" onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} />
                  <div className="mt-2 flex gap-2"><input aria-label="Image address" className="field !py-2 text-xs" placeholder="…or paste an image address (https://…)" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addUrl(); } }} /><button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={addUrl}>Add</button></div>
                  {uploading && <p role="status" className="mt-2 text-xs text-ink-500">Uploading…</p>}
                  <div className="mt-3 flex flex-wrap gap-3">
                    {d.images.map((u, i) => (
                      <div key={u + i} className="relative">
                        <img src={imgUrl(u, 200)} alt="" className="h-24 w-20 rounded-xl bg-cement-100 object-cover" />
                        {i === 0 && <span className="chip absolute bottom-1 left-1 bg-white/90 !px-2 !py-0.5 text-[10px] text-ink">Main</span>}
                        {i > 0 && <button type="button" aria-label="Make this the main photo" title="Make main" onClick={() => set('images', [u, ...d.images.filter((_, n) => n !== i)])} className="absolute bottom-1 left-1 rounded-full bg-ink/70 px-2 py-0.5 text-[10px] font-semibold text-white">Make main</button>}
                        <button type="button" aria-label="Remove photo" onClick={() => set('images', d.images.filter((_, n) => n !== i))} className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-ink text-white"><X size={12} /></button>
                      </div>
                    ))}
                    {d.images.length === 0 && <p className="text-xs text-ink-500">No photos: the category picture, or its products' photos, are used.</p>}
                  </div>
                </div>

                <PairList title="Specifications" hint="The “At a glance” table, for example Fabric: 100% combed cotton. Blank rows are ignored. Left empty, it is built from the products." rows={d.specs} keys={['label', 'value']} labels={['Label (Fabric)', 'Value (100% cotton)']} add="Row" onChange={(r) => set('specs', r)} />
                <PairList title="Benefits" hint="Short ticked points. Left empty, the products' highlight lines are used." rows={d.benefits} keys={['title', 'text']} labels={['Benefit (Breathable)', 'One sentence about it']} area add="Benefit" onChange={(r) => set('benefits', r)} />
                <PairList title="Feature cards" hint="Numbered cards under “Why choose our …”. Left empty, the section is not shown." rows={d.features} keys={['title', 'text']} labels={['Title (Premium fabric)', 'One or two sentences']} area add="Card" onChange={(r) => set('features', r)} />

                <div><label className="label" htmlFor="ag-c">Customisation methods (one per line)</label><textarea id="ag-c" rows={4} className="field" placeholder={'Screen printing\nEmbroidery'} value={d.customisation} onChange={(e) => set('customisation', e.target.value)} /></div>
                <div><label className="label" htmlFor="ag-u">Popular uses (one per line)</label><textarea id="ag-u" rows={4} className="field" placeholder={'Corporate uniforms\nSchool wear'} value={d.use_cases} onChange={(e) => set('use_cases', e.target.value)} /></div>
              </div>
              {err && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div>{existing && <button type="button" className="text-sm font-semibold text-brand-600" onClick={remove}>Delete page (use the automatic one)</button>}</div>
                <div className="flex gap-3"><button type="button" className="btn btn-ghost" onClick={() => setD(null)}>Cancel</button><button disabled={busy || uploading} className="btn btn-primary">{busy ? 'Saving…' : 'Save page'}</button></div>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
