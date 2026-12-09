import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, MessageCircle, Palette, Users } from 'lucide-react';
import { fetchCategories, fetchGarmentInfo, fetchProducts } from '../lib/api';
import type { Category, GarmentInfo as Info, Product } from '../lib/types';
import { derivedBenefits, derivedSpecs, enquiryProductFor, garmentImages } from '../lib/garments';
import { garmentFor, ProductArt } from '../lib/placeholder';
import { displayPrice } from '../lib/shopFilter';
import { inr } from '../lib/format';
import { scrollToEl } from '../lib/smooth';
import { useSite } from '../lib/content';
import { SITE } from '../lib/config';
import { Reveal } from './motion';
import ProductCard from './ProductCard';
import Img from './Img';

/*
 * Services page, above "Bulk orders": the garment a visitor picked in "Shop by garment" (/services?garment=<category slug>).
 * What it shows comes from Admin > Garment pages (the garment_info table). Whatever Admin has not written is built from the
 * garment's products (fabric, weight, sizes, colours, price) or left out, so a garment never shows an empty page.
 * Sections: a picture gallery with the headline, introduction and actions; "at a glance" specifications; benefits; feature
 * cards; customisation methods and use cases; and the garment's ready-stock products.
 */
const chipCls = (on: boolean) => `shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${on ? 'border-ink bg-ink text-white' : 'border-ink/12 bg-white text-ink hover:border-ink/35'}`;

export default function GarmentInfo() {
  const [sp] = useSearchParams(); const slug = sp.get('garment');
  const site = useSite();
  const [data, setData] = useState<{ cats: Category[]; products: Product[] } | null>(null);
  const [info, setInfo] = useState<Info | null | undefined>(undefined);   // undefined: still loading
  const [pic, setPic] = useState(0);
  const root = useRef<HTMLElement>(null); const scrolledTo = useRef<string | null>(null);

  useEffect(() => {
    if (!slug || data) return; let on = true;
    Promise.all([fetchCategories(), fetchProducts()]).then(([cats, products]) => { if (on) setData({ cats, products }); }).catch(() => { if (on) setData({ cats: [], products: [] }); });
    return () => { on = false; };
  }, [!!slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const cat = data?.cats.find((c) => c.slug === slug);
  useEffect(() => {
    setPic(0); setInfo(undefined); if (!cat) return; let on = true;
    fetchGarmentInfo(cat.id).then((i) => { if (on) setInfo(i); });
    return () => { on = false; };
  }, [cat?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // bring the section into view: after the page's entrance animation when arriving from the home page, straight away when switching garment here
  useEffect(() => {
    if (!slug || !data || scrolledTo.current === slug) return;
    const first = scrolledTo.current === null;
    const t = window.setTimeout(() => { scrolledTo.current = slug; if (root.current) scrollToEl(root.current, -110); }, first ? 500 : 60);
    return () => window.clearTimeout(t);
  }, [slug, data]);

  const products = useMemo(() => (cat && data ? data.products.filter((p) => p.categories?.slug === cat.slug) : []), [cat, data]);
  if (!slug) return null;

  const loading = !data || (cat && info === undefined);
  const kind = cat ? garmentFor({ name: cat.name, categoryName: cat.name, categorySlug: cat.slug, bodyPart: cat.body_part }) : 'tee';
  const pics = cat ? garmentImages(info ?? null, cat.image_url, products) : [];
  const specRows = info?.specs.length ? info.specs : derivedSpecs(products);
  const benefits = info?.benefits.length ? info.benefits : derivedBenefits(products);
  const features = info?.features ?? [];
  const from = info?.price_from ?? (products.length ? Math.min(...products.map(displayPrice)) : null);
  const waText = cat ? `Hi Aureson Apparels, I would like details and a quotation for ${cat.name}.` : '';

  return (
    <section ref={root} id="garment-info" className="container-x scroll-mt-28 pb-14 sm:pb-16" aria-labelledby="garment-title">
      <Reveal>
        <p className="eyebrow">Garment details</p>
        <h2 id="garment-title" className="h-display mt-2 text-3xl sm:text-4xl">{cat?.name ?? (data ? 'Garment not found' : 'Loading…')}</h2>
      </Reveal>

      {/* switch garment without going back to the home page */}
      {data && data.cats.length > 0 && (
        <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label="Choose a garment">
          {data.cats.map((c) => <Link key={c.id} to={`/services?garment=${encodeURIComponent(c.slug)}`} replace aria-current={c.slug === slug ? 'true' : undefined} className={chipCls(c.slug === slug)}>{c.name}</Link>)}
        </div>
      )}

      {loading ? <div className="skeleton mt-6 h-[28rem]" aria-label="Loading garment details" role="status" /> : !cat ? (
        <div className="glass mt-6 rounded-3xl p-8 text-center"><p className="font-display text-lg font-semibold">We could not find that garment.</p><p className="mt-2 text-sm text-ink-500">Pick one above, or browse the whole range in the shop.</p><Link to="/shop" className="btn btn-primary mt-5">Browse the shop</Link></div>
      ) : (<>
        {/* gallery + headline, introduction and actions */}
        <div className="glass mt-6 grid gap-6 rounded-3xl p-4 sm:p-6 lg:grid-cols-[.9fr_1.1fr] lg:gap-10 lg:p-8">
          <div className="min-w-0">
            <div className="zoom-wrap relative aspect-square overflow-hidden rounded-2xl bg-mint-100">
              {pics[pic] ? <Img key={pics[pic]} src={pics[pic]} w={1000} widths={[500, 800, 1000, 1400]} sizes="(min-width: 1024px) 40vw, 100vw" alt={`${cat.name}, photo ${pic + 1}`} eager className="absolute inset-0 h-full w-full object-cover" />
                : <div className="grid h-full place-items-center p-8"><ProductArt kind={kind} color="Red" label={cat.name} /></div>}
            </div>
            {pics.length > 1 && (
              <div className="no-scrollbar mt-3 flex gap-2.5 overflow-x-auto" role="group" aria-label="Photos">
                {pics.map((u, i) => (
                  <button key={u + i} type="button" onClick={() => setPic(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === pic ? 'true' : undefined}
                    className={`h-16 w-14 shrink-0 overflow-hidden rounded-xl border-2 transition sm:h-20 sm:w-16 ${i === pic ? 'border-brand-500 shadow-red' : 'border-transparent opacity-70 hover:opacity-100'}`}>
                    <Img src={u} w={200} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="min-w-0 self-center">
            <h3 className="font-display text-2xl font-semibold leading-tight sm:text-3xl">{info?.headline || `${cat.name}, made in Tiruppur`}</h3>
            <p className="mt-3 leading-relaxed text-ink-600">{info?.intro || `${cat.name} from our Tiruppur knitwear unit. Buy ready stock from the shop, or order in bulk from ${SITE.moq} pcs with your own printing or embroidery.`}</p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {from !== null && from > 0 && <span className="chip bg-emerald-100 text-emerald-800">Starting from {inr(from)}</span>}
              <span className="chip bg-lilac-100 text-ink">Bulk orders from {SITE.moq} pcs</span>
              <span className="chip bg-peach-100 text-ink">{cat.body_part === 'lower' ? 'Lower body' : 'Upper body'}</span>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to={`/bulk-enquiry?product=${encodeURIComponent(enquiryProductFor(cat.slug, cat.name))}`} className="btn btn-primary">Get a bulk quote <ArrowRight size={16} aria-hidden /></Link>
              <Link to={`/shop?cat=${encodeURIComponent(cat.slug)}`} className="btn btn-ghost">Shop {cat.name}</Link>
              <a href={site.wa(waText)} target="_blank" rel="noreferrer" className="btn btn-ghost"><MessageCircle size={16} aria-hidden /> WhatsApp</a>
            </div>
          </div>
        </div>

        {/* specifications and benefits */}
        {(specRows.length > 0 || benefits.length > 0) && (
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            {specRows.length > 0 && (
              <div className="glass rounded-3xl p-5 sm:p-7">
                <h3 className="font-display text-xl font-semibold">At a glance</h3>
                <dl className="mt-3">
                  {specRows.map((r) => <div key={r.label} className="grid grid-cols-[7.5rem_1fr] gap-4 border-b border-ink/10 py-3 text-sm last:border-0 sm:grid-cols-[9rem_1fr]"><dt className="text-ink-500">{r.label}</dt><dd className="font-medium">{r.value}</dd></div>)}
                </dl>
              </div>
            )}
            {benefits.length > 0 && (
              <div className="glass rounded-3xl p-5 sm:p-7">
                <h3 className="font-display text-xl font-semibold">Benefits</h3>
                <ul className="mt-4 space-y-4">
                  {benefits.map((b) => (
                    <li key={b.title + b.text} className="flex gap-3">
                      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700"><Check size={14} aria-hidden /></span>
                      <div className="min-w-0 text-sm"><p className="font-semibold">{b.title}</p>{b.text && <p className="mt-0.5 leading-relaxed text-ink-500">{b.text}</p>}</div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* feature cards */}
        {features.length > 0 && (
          <div className="mt-10">
            <h3 className="font-display text-2xl font-semibold">Why choose our {cat.name.toLowerCase()}</h3>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((f, i) => (
                <li key={f.title + i} className="gloss-card"><div className="relative z-10 p-5 sm:p-6">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand-500 font-display text-sm font-bold text-white shadow-red">{String(i + 1).padStart(2, '0')}</span>
                  <h4 className="mt-4 font-display text-lg font-semibold">{f.title}</h4>
                  {f.text && <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{f.text}</p>}
                </div></li>
              ))}
            </ul>
          </div>
        )}

        {/* customisation and use cases */}
        {((info?.customisation.length ?? 0) > 0 || (info?.use_cases.length ?? 0) > 0) && (
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            {(info?.customisation.length ?? 0) > 0 && (
              <div className="glass rounded-3xl p-5 sm:p-7"><h3 className="flex items-center gap-2 font-display text-xl font-semibold"><Palette size={20} className="text-brand-500" aria-hidden /> Customisation</h3>
                <ul className="mt-4 flex flex-wrap gap-2">{info!.customisation.map((c) => <li key={c} className="chip bg-lilac-100 text-ink">{c}</li>)}</ul></div>
            )}
            {(info?.use_cases.length ?? 0) > 0 && (
              <div className="glass rounded-3xl p-5 sm:p-7"><h3 className="flex items-center gap-2 font-display text-xl font-semibold"><Users size={20} className="text-brand-500" aria-hidden /> Popular uses</h3>
                <ul className="mt-4 flex flex-wrap gap-2">{info!.use_cases.map((c) => <li key={c} className="chip bg-peach-100 text-ink">{c}</li>)}</ul></div>
            )}
          </div>
        )}

        {/* ready stock */}
        {products.length > 0 && (
          <div className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-3"><h3 className="font-display text-2xl font-semibold">Ready stock in {cat.name}</h3><Link to={`/shop?cat=${encodeURIComponent(cat.slug)}`} className="link-u text-sm font-semibold">View all in the shop</Link></div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">{products.slice(0, 4).map((p) => <ProductCard key={p.id} p={p} />)}</div>
          </div>
        )}
      </>)}
    </section>
  );
}
