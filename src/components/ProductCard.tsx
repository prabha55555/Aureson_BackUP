import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Product } from '../lib/types';
import { inr } from '../lib/format';
import { stockLabel } from '../lib/api';
import { garmentFor, ProductArt } from '../lib/placeholder';
import { FEATURES } from '../lib/config';
import WishlistButton from './Wishlist';
import { ModelViewer } from './ProductViewer';
import { effectivePercent } from '../../shared/pricing';
import { imgSrcSet, imgUrl } from '../../shared/media';
import { displayPrice, isNew } from '../lib/shopFilter';

/**
 * True while the element is near the viewport. With `sticky` it latches on the first time (a product's own .glb is
 * downloaded once and then kept). Without it, it follows the viewport, so a procedural tee exists only while its card
 * is on screen, and its WebGL context is released when the card scrolls away.
 */
function useNearView<T extends Element>(sticky = true) {
  const ref = useRef<T>(null); const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el || (sticky && seen)) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver((entries) => {
      const on = entries.some((e) => e.isIntersecting);
      if (sticky) { if (on) { setSeen(true); io.disconnect(); } } else setSeen(on);
    }, { rootMargin: '160px' });
    io.observe(el); return () => io.disconnect();
  }, [seen, sticky]);
  return [ref, seen] as const;
}

const FLIP_IN_MS = 500;    // a mouse must rest on the card this long before it turns (a pointer passing over does nothing)
const FLIP_OUT_MS = 450;   // and must be away this long before it turns back (a small slip off the edge does nothing)
const FLIP_TURN_MS = 1000; // one turn lasts this long (the CSS transition is the same); nothing can start another turn until it is over

export default function ProductCard({ p }: { p: Product }) {
  const s = stockLabel(p);
  const colors = [...new Set((p.product_variants ?? []).map((v) => v.color))];
  const pct = effectivePercent(p, 1);
  const price = displayPrice(p);
  const strike = pct > 0 ? Number(p.price) : p.mrp && p.mrp > price ? Number(p.mrp) : null;
  const kind = garmentFor({ name: p.name, categoryName: p.categories?.name, categorySlug: p.categories?.slug, bodyPart: p.categories?.body_part });
  const hasPhoto = !!p.image_urls[0];
  // 3D for every product: its own .glb when it has one, otherwise a garment built in code (tee or shorts) with the product's photo on the front
  const garment = p.categories?.body_part === 'lower' ? 'shorts' : 'tee';
  const [flipped, setFlipped] = useState(false);
  // One turn per intended hover. The pointer only says "inside" or "outside" (movement over the card does nothing); the card
  // turns when that has stayed true for a moment, never while a turn is still running, and a pointer that changes its mind
  // before the moment is up cancels it. So small cursor movements can never shake the card or turn it back and forth.
  const hoverTimer = useRef<number | undefined>(undefined);
  const inside = useRef(false);
  const turnEnds = useRef(0);
  const flippedNow = useRef(false); flippedNow.current = flipped;
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  const turnTo = useCallback((to: boolean) => { turnEnds.current = Date.now() + FLIP_TURN_MS; setFlipped(to); }, []);
  const settle = useCallback(() => {
    window.clearTimeout(hoverTimer.current);
    const want = inside.current;
    if (want === flippedNow.current) return;
    const wait = Math.max(want ? FLIP_IN_MS : FLIP_OUT_MS, turnEnds.current - Date.now() + 80);
    hoverTimer.current = window.setTimeout(() => { if (inside.current === want && flippedNow.current !== want) turnTo(want); }, wait);
  }, [turnTo]);
  // Mouse only: touch and pen use the Details button, the keyboard uses it too.
  const hover = (on: boolean) => (e: React.PointerEvent) => { if (e.pointerType !== 'mouse') return; inside.current = on; settle(); };
  const [modelOk, setModelOk] = useState(true);
  const [modelReady, setModelReady] = useState(false);
  const [mediaRef, nearView] = useNearView<HTMLDivElement>(!!p.model_url);
  const has3d = !!p.model_url || FEATURES.proceduralGarment3D; // a real uploaded model, or the optional in-code cut-out
  const live = modelOk && nearView && has3d;
  const onFail = useCallback(() => setModelOk(false), []);
  const onReady = useCallback(() => setModelReady(true), []);
  // when the 3D viewer leaves the screen, the photo (or flat placeholder) comes back until it is ready again
  useEffect(() => { if (!live) setModelReady(false); }, [live]);
  const photo = hasPhoto ? (
    <img src={imgUrl(p.image_urls[0], 640)} srcSet={imgSrcSet(p.image_urls[0], [360, 640, 960])} sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw" alt={p.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
  ) : (
    <div className="grid h-full place-items-center p-6"><ProductArt kind={kind} color={colors[0] || 'Red'} label={p.name} /></div>
  );
  return (
    <div className="scroll-rise">
      <div className={`flip-scene${flipped ? ' is-flipped' : ''}`} onPointerEnter={hover(true)} onPointerLeave={hover(false)}>
        <div className={`flip-inner ${flipped ? 'is-flipped' : ''}`}>
          {/* front: photo (replaced by the turning 3D garment once it is ready) and the basics */}
          <div className="flip-front">
            <Link to={`/product/${p.slug}`} className="gloss-card group block">
              <div aria-hidden className="h-1.5 bg-brand-500" /><div ref={mediaRef} className="zoom-wrap relative aspect-[4/5] bg-mint-100">
                <div className={`absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none ${live && modelReady ? 'opacity-0' : ''}`}>{photo}</div>
                {live && <ModelViewer compact url={p.model_url || undefined} photo={p.model_url ? undefined : p.image_urls[0]} garment={garment} procedural={colors[0] || 'Red'} alt={p.name} onFail={onFail} onReady={onReady} />}
                <span className={`chip absolute left-3 top-3 z-10 ${s.ok ? 'bg-white/90 text-emerald-700' : 'bg-peach-200 text-ink'}`}>{s.text}</span>
                <WishlistButton productId={p.id} name={p.name} className="absolute bottom-3 right-3 z-20" />
                <div className="absolute right-3 top-3 z-10 flex flex-col items-end gap-1.5">
                  {pct > 0 && <span className="chip btn-primary !text-white">-{Math.round(pct)}%</span>}
                  {isNew(p) && <span className="chip bg-lilac-200 text-ink">New</span>}
                </div>
                {modelOk && has3d && <span className="chip absolute bottom-3 left-3 z-10 bg-lilac-100 text-ink">3D</span>}
              </div>
              <div className="relative z-10 p-4 sm:p-5">
                {p.categories?.name && <p className="text-xs font-medium text-brand-600">{p.categories.name}</p>}
                <h3 className="mt-1 line-clamp-2 font-display text-[15px] font-semibold leading-snug sm:text-base">{p.name}</h3>
                <div className="mt-3 flex items-end justify-between gap-2">
                  <div>
                    <span className="font-display text-lg font-bold">{inr(price)}</span>
                    {strike && <span className="ml-2 text-xs text-ink-400 line-through">{inr(strike)}</span>}
                  </div>
                  <span className="hidden text-xs text-ink-500 sm:block">{[p.fabric, p.gsm ? `${p.gsm} GSM` : null].filter(Boolean).join(' · ')}</span>
                </div>
                {(p.bulk_tiers?.length ?? 0) > 0 && <p className="mt-2 text-xs font-medium text-emerald-700">Bulk: {p.bulk_tiers[0].min_qty}+ pcs save {p.bulk_tiers[0].percent}%</p>}
                <button type="button" aria-pressed={flipped} onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.clearTimeout(hoverTimer.current); if (Date.now() >= turnEnds.current) turnTo(!flipped); }}
                  className="mt-3 inline-flex items-center rounded-full bg-lilac-100 px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-lilac-200">
                  {flipped ? 'Back to photo' : 'Details'}
                </button>
              </div>
            </Link>
          </div>
          {/* back: the details, shown when a mouse rests on the card, or with the Details button (touch and keyboard) */}
          <div aria-hidden={!flipped} className="flip-back gloss-card flex flex-col overflow-hidden p-4 sm:p-6">
            {p.categories?.name && <p className="text-xs font-medium text-brand-600">{p.categories.name}</p>}
            <h3 className="mt-1 line-clamp-2 font-display text-base font-semibold leading-snug sm:text-lg">{p.name}</h3>
            <dl className="mt-3 space-y-2 text-[13px] sm:mt-4 sm:space-y-2.5 sm:text-sm">
              <div className="flex justify-between gap-3"><dt className="text-ink-500">Fabric</dt><dd className="text-right font-medium">{p.fabric || 'Ask us'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-500">GSM</dt><dd className="font-medium">{p.gsm || 'Ask us'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-500">Colours</dt><dd className="font-medium">{colors.length || 'Ask us'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-500">Availability</dt><dd className="text-right font-medium">{s.text}</dd></div>
              {(p.bulk_tiers?.length ?? 0) > 0 && <div className="flex justify-between gap-3"><dt className="text-ink-500">Bulk</dt><dd className="text-right font-medium text-emerald-700">{p.bulk_tiers[0].min_qty}+ pcs, {p.bulk_tiers[0].percent}% off</dd></div>}
            </dl>
            <p className="mt-3 font-display text-lg font-bold sm:mt-5 sm:text-xl">{inr(price)}</p>
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
              <Link to={`/product/${p.slug}`} tabIndex={flipped ? 0 : -1} className="btn btn-primary btn-sm">View product</Link>
              <button type="button" tabIndex={flipped ? 0 : -1} onClick={() => { window.clearTimeout(hoverTimer.current); if (Date.now() >= turnEnds.current) turnTo(false); }}
                className="inline-flex items-center rounded-full bg-lilac-100 px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-lilac-200">Back to photo</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
