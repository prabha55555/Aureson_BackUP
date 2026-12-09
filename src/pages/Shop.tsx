import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { PageHero, ProductSkeletons } from '../components/ui';
import ProductCard from '../components/ProductCard';
import { ProductRail } from '../components/Carousels';
import Select from '../components/Select';
import { fetchCategories, fetchProducts } from '../lib/api';
import type { Category, Product } from '../lib/types';
import { activeCount, applyFilters, facets, fromParams, isNew, matches, toParams, type Facets, type Filters } from '../lib/shopFilter';
import { swatch } from '../lib/colors';
import { inr } from '../lib/format';
import { lockScroll } from '../lib/smooth';
import { useSeo } from '../lib/seo';
import { useContent } from '../lib/content';

const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
type SetFilters = (p: Partial<Filters>) => void;
const has = (list: string[], v: string) => list.map((x) => x.toLowerCase()).includes(v.toLowerCase());

/* ---------------------------------------------------------------------------------------------------------------------------
 * The filter controls. Each is written once and used twice: inside a drop-down of the horizontal bar (computers) and inside the
 * accordion of the filter sheet (phones and tablets). Nothing here changes what a filter does.
 * ------------------------------------------------------------------------------------------------------------------------- */
function BodyPartFilter({ f, set, cats, className = '' }: { f: Filters; set: SetFilters; cats: Category[]; className?: string }) {
  return (
    <div role="group" aria-label="Body part" className={`grid grid-cols-3 gap-2 ${className}`}>
      {([['', 'All'], ['upper', 'Upper'], ['lower', 'Lower']] as const).map(([v, l]) => (
        <button key={v} type="button" onClick={() => set({ body: v, cats: v ? f.cats.filter((s) => cats.find((c) => c.slug === s)?.body_part === v) : f.cats })} aria-pressed={f.body === v} className={`btn btn-sm ${f.body === v ? 'btn-dark' : 'btn-ghost'}`}>{l}</button>
      ))}
    </div>
  );
}
function CategoryFilter({ f, set, all, cats }: { f: Filters; set: SetFilters; all: Product[]; cats: Category[] }) {
  const visible = cats.filter((c) => !f.body || c.body_part === f.body);
  const count = (slug: string) => all.filter((p) => matches(p, { ...f, cats: [] }) && p.categories?.slug === slug).length;
  return (
    <ul className="space-y-2">{visible.map((c) => (
      <li key={c.id}><label className="flex cursor-pointer items-center gap-2.5 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#e5232d]" checked={f.cats.includes(c.slug)} onChange={() => set({ cats: toggle(f.cats, c.slug) })} />{c.name}<span className="ml-auto text-xs text-ink-400">{count(c.slug)}</span></label></li>
    ))}</ul>
  );
}
function PriceFilter({ f, set, fc }: { f: Filters; set: SetFilters; fc: Facets }) {
  const [min, setMin] = useState(f.min?.toString() ?? ''); const [max, setMax] = useState(f.max?.toString() ?? '');
  useEffect(() => { setMin(f.min?.toString() ?? ''); setMax(f.max?.toString() ?? ''); }, [f.min, f.max]);
  const live = useRef(set); live.current = set;   // always the newest `set`, so a price typed a moment ago can never undo a filter chosen since
  const commit = (a = min, b = max) => live.current({ min: a === '' ? null : Math.max(0, Number(a)), max: b === '' ? null : Math.max(0, Number(b)) });
  // applied a moment after typing stops (and straight away on Enter or leaving the box), so the list follows without a button
  useEffect(() => {
    if ((min === '' ? null : Number(min)) === f.min && (max === '' ? null : Number(max)) === f.max) return;
    const t = window.setTimeout(() => commit(), 500); return () => window.clearTimeout(t);
  }, [min, max]); // eslint-disable-line react-hooks/exhaustive-deps
  const box = (label: string, v: string, setV: (s: string) => void, ph: number) => (
    <input className="field !px-3 !py-2" inputMode="numeric" placeholder={String(ph)} aria-label={label} value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} onBlur={() => commit()} onKeyDown={(e) => e.key === 'Enter' && commit()} />
  );
  return (
    <div>
      <div className="flex items-center gap-2">{box('Minimum price', min, setMin, fc.minPrice)}<span>–</span>{box('Maximum price', max, setMax, fc.maxPrice)}</div>
      <p className="mt-2 text-xs text-ink-500">Range in store: {inr(fc.minPrice)} – {inr(fc.maxPrice)}</p>
    </div>
  );
}
function SizeFilter({ f, set, fc }: { f: Filters; set: SetFilters; fc: Facets }) {
  return <div className="flex flex-wrap gap-2">{fc.sizes.map((s) => <button key={s} type="button" onClick={() => set({ sizes: toggle(f.sizes, s) })} aria-pressed={f.sizes.includes(s)} className={`min-w-[2.75rem] rounded-xl border px-3 py-1.5 text-sm font-semibold transition ${f.sizes.includes(s) ? 'border-ink bg-ink text-white' : 'border-ink/15 bg-cement-100 hover:border-ink'}`}>{s}</button>)}</div>;
}
function ColourFilter({ f, set, fc }: { f: Filters; set: SetFilters; fc: Facets }) {
  return <div className="flex flex-wrap gap-2.5">{fc.colors.map((c) => <button key={c} type="button" onClick={() => set({ colors: toggle(f.colors, c) })} title={c} aria-label={c} aria-pressed={has(f.colors, c)} className={`h-8 w-8 rounded-full border-2 transition ${has(f.colors, c) ? 'scale-110 border-brand-500 shadow-red' : 'border-cement-300 shadow-gloss'}`} style={{ background: `linear-gradient(145deg, rgba(255,255,255,.35), transparent 60%), ${swatch(c)}` }} />)}</div>;
}
function FabricFilter({ f, set, fc }: { f: Filters; set: SetFilters; fc: Facets }) {
  return <ul className="space-y-2">{fc.fabrics.map((x) => <li key={x}><label className="flex cursor-pointer items-center gap-2.5 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#e5232d]" checked={has(f.fabrics, x)} onChange={() => set({ fabrics: toggle(f.fabrics, x) })} />{x}</label></li>)}</ul>;
}
function StockFilter({ f, set }: { f: Filters; set: SetFilters }) {
  return (
    <ul className="space-y-2.5 text-sm">
      {([['inStock', 'In stock only'], ['onOffer', 'On offer / discounted'], ['newOnly', 'New arrivals']] as const).map(([k, l]) => (
        <li key={k}><label className="flex cursor-pointer items-center gap-2.5"><input type="checkbox" className="h-4 w-4 accent-[#e5232d]" checked={f[k]} onChange={(e) => set({ [k]: e.target.checked } as Partial<Filters>)} />{l}</label></li>
      ))}
    </ul>
  );
}

/** What each drop-down of the bar counts, and how its own filters are cleared. */
const groupCounts = (f: Filters) => ({
  cats: f.cats.length, price: (f.min !== null ? 1 : 0) + (f.max !== null ? 1 : 0) > 0 ? 1 : 0, sizes: f.sizes.length, colors: f.colors.length, fabrics: f.fabrics.length, stock: (f.inStock ? 1 : 0) + (f.onOffer ? 1 : 0) + (f.newOnly ? 1 : 0),
});

/* ---------------- computers: the horizontal bar ---------------- */
function FilterDrop({ label, count, children, onClear, align = 'left' }: { label: string; count: number; children: React.ReactNode; onClear: () => void; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false); const box = useRef<HTMLDivElement>(null); const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-[border-color,background-color,box-shadow] duration-200 ${count > 0 ? 'border-brand-500/60 bg-brand-50 text-brand-700' : 'border-ink/12 bg-white text-ink hover:border-ink/35'} ${open ? 'shadow-[0_0_0_4px_rgba(229,35,45,.12)]' : ''}`}>
        {label}
        {count > 0 && <span className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-brand-500 px-1 text-[11px] font-bold leading-none text-white">{count}</span>}
        <ChevronDown size={15} aria-hidden className={`transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div id={id} role="dialog" aria-label={`${label} filter`} initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }} transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute top-full z-30 mt-2 w-72 rounded-2xl border border-ink/10 bg-white p-4 shadow-[var(--e-sh-3)] ${align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'}`}>
            <div className="max-h-72 overflow-y-auto overscroll-contain pr-1" data-lenis-prevent>{children}</div>
            {count > 0 && <div className="mt-3 flex justify-end border-t border-ink/10 pt-3"><button type="button" className="text-xs font-semibold text-brand-600 hover:underline" onClick={onClear}>Clear {label.toLowerCase()}</button></div>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
function FilterBar({ f, set, all, cats, fc }: { f: Filters; set: SetFilters; all: Product[]; cats: Category[]; fc: Facets }) {
  const c = groupCounts(f);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" role="group" aria-label="Filters">
      <span className="text-sm font-semibold text-ink-500">Filter</span>
      <BodyPartFilter f={f} set={set} cats={cats} className="w-52" />
      <span aria-hidden className="hidden h-6 w-px bg-ink/10 xl:block" />
      <FilterDrop label="Category" count={c.cats} onClear={() => set({ cats: [] })}><CategoryFilter f={f} set={set} all={all} cats={cats} /></FilterDrop>
      <FilterDrop label="Price" count={c.price} onClear={() => set({ min: null, max: null })}><PriceFilter f={f} set={set} fc={fc} /></FilterDrop>
      {fc.sizes.length > 0 && <FilterDrop label="Size" count={c.sizes} onClear={() => set({ sizes: [] })}><SizeFilter f={f} set={set} fc={fc} /></FilterDrop>}
      {fc.colors.length > 0 && <FilterDrop label="Colour" count={c.colors} align="right" onClear={() => set({ colors: [] })}><ColourFilter f={f} set={set} fc={fc} /></FilterDrop>}
      {fc.fabrics.length > 0 && <FilterDrop label="Fabric" count={c.fabrics} align="right" onClear={() => set({ fabrics: [] })}><FabricFilter f={f} set={set} fc={fc} /></FilterDrop>}
      <FilterDrop label="Availability" count={c.stock} align="right" onClear={() => set({ inStock: false, onOffer: false, newOnly: false })}><StockFilter f={f} set={set} /></FilterDrop>
    </div>
  );
}

/* ---------------- phones and tablets: category chips + the filter sheet ---------------- */
function Group({ title, children, open = true, count = 0 }: { title: string; children: React.ReactNode; open?: boolean; count?: number }) {
  return (
    <details open={open} className="group border-b border-ink/10 py-4 last:border-0">
      <summary className="flex cursor-pointer list-none items-center justify-between font-display text-sm font-semibold">
        <span className="flex items-center gap-2">{title}{count > 0 && <span className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-brand-500 px-1 text-[11px] font-bold leading-none text-white">{count}</span>}</span>
        <span className="text-brand-500 transition-transform group-open:rotate-45" aria-hidden>+</span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
function FilterPanel({ f, set, all, cats, fc }: { f: Filters; set: SetFilters; all: Product[]; cats: Category[]; fc: Facets }) {
  const c = groupCounts(f);
  return (
    <div>
      <Group title="Body part" count={f.body ? 1 : 0}><BodyPartFilter f={f} set={set} cats={cats} /></Group>
      <Group title="Category" count={c.cats}><CategoryFilter f={f} set={set} all={all} cats={cats} /></Group>
      <Group title="Price (₹)" count={c.price}><PriceFilter f={f} set={set} fc={fc} /></Group>
      {fc.sizes.length > 0 && <Group title="Size" count={c.sizes}><SizeFilter f={f} set={set} fc={fc} /></Group>}
      {fc.colors.length > 0 && <Group title="Colour" count={c.colors}><ColourFilter f={f} set={set} fc={fc} /></Group>}
      {fc.fabrics.length > 0 && <Group title="Fabric" open={false} count={c.fabrics}><FabricFilter f={f} set={set} fc={fc} /></Group>}
      <Group title="Availability & offers" count={c.stock}><StockFilter f={f} set={set} /></Group>
    </div>
  );
}
/** One line of category chips that scrolls sideways: the quickest filter on a phone. */
function CategoryChips({ f, set, cats }: { f: Filters; set: SetFilters; cats: Category[] }) {
  const visible = cats.filter((c) => !f.body || c.body_part === f.body);
  const chip = (on: boolean) => `shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${on ? 'border-ink bg-ink text-white' : 'border-ink/12 bg-white text-ink hover:border-ink/35'}`;
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6" role="group" aria-label="Categories">
      <button type="button" onClick={() => set({ cats: [] })} aria-pressed={f.cats.length === 0} className={chip(f.cats.length === 0)}>All</button>
      {visible.map((c) => <button key={c.id} type="button" onClick={() => set({ cats: toggle(f.cats, c.slug) })} aria-pressed={f.cats.includes(c.slug)} className={chip(f.cats.includes(c.slug))}>{c.name}</button>)}
    </div>
  );
}
function FilterSheet({ onClose, onClear, shown, children }: { onClose: () => void; onClear: () => void; shown: number; children: React.ReactNode }) {
  const drag = useDragControls();
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  return (<>
    <motion.div className="fixed inset-0 z-[60] bg-ink/50 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
    <motion.aside role="dialog" aria-modal="true" aria-label="Filters" className="max-h-sheet fixed inset-x-0 bottom-0 z-[61] mx-auto flex max-w-xl flex-col rounded-t-[1.75rem] bg-white shadow-[var(--e-sh-3)]"
      initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 34, stiffness: 320 }}
      drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) onClose(); }}>
      <div className="touch-none px-5 pb-2 pt-3" onPointerDown={(e) => drag.start(e)}>
        <span aria-hidden className="mx-auto block h-1.5 w-11 rounded-full bg-ink/15" />
        <div className="mt-3 flex items-center justify-between"><h2 className="font-display text-lg font-semibold">Filters</h2><button type="button" onClick={onClose} aria-label="Close filters" className="grid h-9 w-9 place-items-center rounded-full hover:bg-ink/5"><X size={20} /></button></div>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain px-5" data-lenis-prevent>{children}</div>
      <div className="grid grid-cols-2 gap-3 border-t border-ink/10 p-4" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        <button type="button" className="btn btn-ghost" onClick={onClear}>Clear all</button><button type="button" className="btn btn-primary" onClick={onClose}>Show {shown}</button>
      </div>
    </motion.aside>
  </>);
}

export default function Shop() {
  const { category } = useParams();
  const [sp, setSp] = useSearchParams();
  useSeo({ title: 'Shop', description: 'Comfort tees, tank tops, stringers, gym and hybrid shorts, track pants and hoodies. Filter by size, colour, price and offers.' });
  const title = useContent('shop_title'); const sub = useContent('shop_sub');
  const [cats, setCats] = useState<Category[]>([]);
  const [all, setAll] = useState<Product[] | null>(null);
  const [err, setErr] = useState(''); const [drawer, setDrawer] = useState(false);
  const f = useMemo(() => fromParams(sp), [sp]);
  const set: SetFilters = (patch) => setSp(toParams({ ...f, ...patch }), { replace: true });

  useEffect(() => { fetchCategories().then(setCats).catch(() => undefined); fetchProducts().then(setAll).catch(() => { setErr('Could not load products. Please try again.'); setAll([]); }); }, []);
  useEffect(() => { lockScroll(drawer); return () => lockScroll(false); }, [drawer]);

  const list = useMemo(() => applyFilters(all ?? [], f), [all, f]);
  const fresh = useMemo(() => (all ?? []).filter((p) => isNew(p)).slice(0, 12), [all]);
  const fc = useMemo(() => facets(all ?? []), [all]);
  const n = activeCount(f);

  if (category) return <Navigate to={`/shop?cat=${encodeURIComponent(category)}`} replace />;

  const clearAll = () => setSp(new URLSearchParams(), { replace: true });
  const chips: { label: string; clear: () => void }[] = [
    ...(f.q ? [{ label: `“${f.q}”`, clear: () => set({ q: '' }) }] : []),
    ...(f.body ? [{ label: f.body === 'upper' ? 'Upper body' : 'Lower body', clear: () => set({ body: '' }) }] : []),
    ...f.cats.map((s) => ({ label: cats.find((c) => c.slug === s)?.name ?? s, clear: () => set({ cats: f.cats.filter((x) => x !== s) }) })),
    ...f.sizes.map((s) => ({ label: `Size ${s}`, clear: () => set({ sizes: f.sizes.filter((x) => x !== s) }) })),
    ...f.colors.map((s) => ({ label: s, clear: () => set({ colors: f.colors.filter((x) => x !== s) }) })),
    ...f.fabrics.map((s) => ({ label: s, clear: () => set({ fabrics: f.fabrics.filter((x) => x !== s) }) })),
    ...(f.min !== null || f.max !== null ? [{ label: `₹${f.min ?? 0} – ${f.max !== null ? '₹' + f.max : 'any'}`, clear: () => set({ min: null, max: null }) }] : []),
    ...(f.inStock ? [{ label: 'In stock', clear: () => set({ inStock: false }) }] : []),
    ...(f.onOffer ? [{ label: 'On offer', clear: () => set({ onOffer: false }) }] : []),
    ...(f.newOnly ? [{ label: 'New arrivals', clear: () => set({ newOnly: false }) }] : []),
  ];
  const ready = all !== null;
  const nonSearch = n - (f.q ? 1 : 0);   // filters other than the search box: what the "Filters" button counts

  return (
    <>
      <PageHero eyebrow="Shop" title={title}>{sub}</PageHero>
      <div className="container-x pb-10">
        {n === 0 && fresh.length > 0 && <div className="mb-10"><ProductRail products={fresh} eyebrow="Just in" title="New Arrivals" action={<button className="btn btn-ghost btn-sm" onClick={() => set({ newOnly: true })}>See all</button>} /></div>}

        {/* toolbar: search and sort, then the filters in one horizontal band (a drop-down bar on computers, chips plus a sheet on phones) */}
        <div className="glass rounded-3xl p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-0 flex-1 basis-full sm:basis-64 lg:max-w-md">
              <Search size={16} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input className="field !pl-10 !pr-9" placeholder="Search products…" value={f.q} onChange={(e) => set({ q: e.target.value })} aria-label="Search products" />
              {f.q && <button type="button" onClick={() => set({ q: '' })} aria-label="Clear search" className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-ink-500 hover:bg-ink/5"><X size={15} /></button>}
            </div>
            <button type="button" className="btn btn-ghost lg:hidden" onClick={() => setDrawer(true)} aria-haspopup="dialog"><SlidersHorizontal size={16} /> Filters{nonSearch > 0 && <span className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-brand-500 px-1 text-[11px] font-bold leading-none text-white">{nonSearch}</span>}</button>
            <div className="min-w-0 flex-1 sm:ml-auto sm:flex-none">
              <Select className="sm:w-52" value={f.sort} onChange={(e) => set({ sort: e.target.value as Filters['sort'] })} aria-label="Sort products">
                <option value="new">Newest first</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="popular">Most popular</option><option value="discount">Biggest discount</option>
              </Select>
            </div>
          </div>
          {ready && (<>
            <div className="mt-3 hidden border-t border-ink/10 pt-3 lg:block"><FilterBar f={f} set={set} all={all} cats={cats} fc={fc} /></div>
            <div className="mt-3 lg:hidden"><CategoryChips f={f} set={set} cats={cats} /></div>
          </>)}
        </div>

        <div className="mb-4 mt-5 flex flex-wrap items-center gap-2" aria-live="polite">
          <span className="text-sm text-ink-500">{ready ? `${list.length} product${list.length === 1 ? '' : 's'}` : 'Loading…'}</span>
          {chips.map((c) => <button key={c.label} onClick={c.clear} className="chip gap-1 bg-cement-50/80 text-ink shadow-gloss hover:bg-cement-50">{c.label}<X size={12} /></button>)}
          {n > 0 && <button className="text-xs font-semibold text-brand-600" onClick={clearAll}>Clear all</button>}
        </div>
        {err && <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}
        <div className="grid grid-cols-2 gap-3 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
          {all === null ? <ProductSkeletons n={8} /> : (
            <AnimatePresence mode="popLayout">
              {list.map((p, i) => (
                <motion.div key={p.id} layout initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.45, delay: Math.min(i, 8) * 0.04 }}><ProductCard p={p} /></motion.div>
              ))}
            </AnimatePresence>
          )}
        </div>
        {all && list.length === 0 && !err && (
          <div className="glass mx-auto mt-6 max-w-md rounded-3xl p-8 text-center"><h2 className="font-display text-lg font-semibold">No products match these filters</h2><p className="mt-2 text-sm text-ink-500">Try removing a filter, or <Link to="/custom-tshirts" className="font-semibold text-brand-600">request a custom order</Link>.</p>{n > 0 && <button className="btn btn-primary mt-4" onClick={clearAll}>Clear filters</button>}</div>
        )}
      </div>

      <AnimatePresence>
        {drawer && ready && <FilterSheet onClose={() => setDrawer(false)} onClear={clearAll} shown={list.length}><FilterPanel f={f} set={set} all={all} cats={cats} fc={fc} /></FilterSheet>}
      </AnimatePresence>
    </>
  );
}
