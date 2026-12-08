import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Play, Star, Volume2, VolumeX } from 'lucide-react';
import { fetchBanners, fetchReviews, fetchVideos } from '../lib/api';
import type { Banner, Product, Review, SiteVideo } from '../lib/types';
import { useContent } from '../lib/content';
import { imgUrl, videoPoster, videoUrl } from '../../shared/media';
import { Reveal } from './motion';
import ProductCard from './ProductCard';
import BannerArt from './BannerArt';

/* ---------------- Banner: 21:9 on desktop/tablet, 9:16 on phones. Images only; the whole banner links to /shop ---------------- */
export function BannerCarousel() {
  const [banners, setBanners] = useState<Banner[] | null>(null);
  const [i, setI] = useState(0); const [paused, setPaused] = useState(false);
  const reduce = useReducedMotion(); const touchX = useRef<number | null>(null);
  useEffect(() => { fetchBanners().then(setBanners).catch(() => setBanners([])); }, []);
  const n = banners?.length ?? 0;
  useEffect(() => { if (n < 2 || paused || reduce) return; const t = setInterval(() => setI((x) => (x + 1) % n), 5500); return () => clearInterval(t); }, [n, paused, reduce]);
  const go = (d: number) => setI((x) => (x + d + n) % n);
  const b = banners?.[i % Math.max(n, 1)];
  return (
    <section className="container-x" aria-label="Featured banners">
      <div className="relative" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { if (touchX.current === null || n < 2) return; const dx = e.changedTouches[0].clientX - touchX.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touchX.current = null; }}>
        <Link to="/shop" aria-label="Shop the wears" className="group relative block aspect-[9/16] overflow-hidden rounded-[1.75rem] bg-moon-200 shadow-lift sm:aspect-[21/9] sm:rounded-[2.25rem]">
          {banners === null ? <div className="skeleton absolute inset-0 !rounded-none" /> : n === 0 ? (
            <div className="absolute inset-0 bg-cement-200"><BannerArt /></div>
          ) : (
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.picture key={b!.id} className="absolute inset-0 block" initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}>
                <source media="(min-width: 640px)" srcSet={imgUrl(b!.desktop_url || b!.mobile_url, 1800)} />
                <img src={imgUrl(b!.mobile_url || b!.desktop_url, 900)} alt={b!.alt || 'Aureson Apparels banner'} className="h-full w-full object-cover" fetchPriority={i === 0 ? 'high' : 'auto'} />
              </motion.picture>
            </AnimatePresence>
          )}
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/10 to-transparent" />
        </Link>
        {n > 1 && (<>
          <button onClick={() => go(-1)} aria-label="Previous banner" className="btn btn-ghost btn-sm absolute left-3 top-1/2 hidden -translate-y-1/2 !px-3 sm:inline-flex"><ChevronLeft size={18} /></button>
          <button onClick={() => go(1)} aria-label="Next banner" className="btn btn-ghost btn-sm absolute right-3 top-1/2 hidden -translate-y-1/2 !px-3 sm:inline-flex"><ChevronRight size={18} /></button>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">{banners!.map((x, k) => <button key={x.id} onClick={() => setI(k)} aria-label={`Banner ${k + 1}`} aria-current={k === i} className={`h-2 rounded-full transition-[width,background-color] duration-500 ${k === i ? 'w-8 bg-brand-500' : 'w-2 bg-cement-50/80'}`} />)}</div>
        </>)}
      </div>
    </section>
  );
}

/* ---------------- "Wear the Comfort" + horizontal ad-video carousel (auto + swipe) ---------------- */
/** True when the visitor asked the browser to save data (or is on a very slow link): then videos wait for a tap instead of downloading by themselves. */
const dataSaver = () => { const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection; return !!c && (!!c.saveData || c.effectiveType === 'slow-2g' || c.effectiveType === '2g'); };

export function VideoCarousel() {
  const title = useContent('comfort_title'); const sub = useContent('comfort_sub');
  const [videos, setVideos] = useState<SiteVideo[] | null>(null);
  const [active, setActive] = useState(0); const [muted, setMuted] = useState(true); const [hover, setHover] = useState(false);
  const [onScreen, setOnScreen] = useState(false);                  // the carousel is near the viewport: only then does anything download or play
  const [waiting, setWaiting] = useState<number | null>(null);     // the slide that is buffering
  const [raw, setRaw] = useState<number[]>([]);                      // slides whose light version is not ready yet (just uploaded): they use the original file for now
  const [bad, setBad] = useState<number[]>([]);                     // slides whose file this browser could not play
  const [tapToPlay, setTapToPlay] = useState(false);                // the browser refused to start by itself (low-power mode, data saver)
  const wrap = useRef<HTMLDivElement>(null); const track = useRef<HTMLDivElement>(null); const vids = useRef<(HTMLVideoElement | null)[]>([]);
  const reduce = useReducedMotion();
  useEffect(() => { fetchVideos().then(setVideos).catch(() => setVideos([])); }, []);
  const n = videos?.length ?? 0;

  useEffect(() => { // download and play only while the carousel is near the screen
    const el = wrap.current; if (!el || n === 0) return;
    if (typeof IntersectionObserver === 'undefined') { setOnScreen(true); return; }
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { rootMargin: '240px 0px' });
    io.observe(el); return () => io.disconnect();
  }, [n]);
  useEffect(() => { // which slide is centred
    const el = track.current; if (!el || n === 0) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i)); }), { root: el, threshold: 0.6 });
    Array.from(el.children).forEach((c) => io.observe(c)); return () => io.disconnect();
  }, [n]);
  useEffect(() => { // exactly one slide plays: the centred one, while the page is visible
    const run = () => vids.current.forEach((v, k) => {
      if (!v) return;
      if (k === active && onScreen && !document.hidden && !reduce && !bad.includes(k) && !(tapToPlay && v.paused && dataSaver())) {
        v.muted = muted;
        const p = v.play(); if (p) p.then(() => setTapToPlay(false)).catch(() => setTapToPlay(true));
      } else v.pause();
    });
    run(); document.addEventListener('visibilitychange', run); return () => document.removeEventListener('visibilitychange', run);
  }, [active, muted, n, reduce, onScreen, bad, tapToPlay]);
  useEffect(() => { if (onScreen && dataSaver()) setTapToPlay(true); }, [onScreen]);
  const go = (k: number) => { const el = track.current; const c = el?.children[k] as HTMLElement | undefined; if (el && c) el.scrollTo({ left: c.offsetLeft - (el.clientWidth - c.clientWidth) / 2, behavior: 'smooth' }); };
  useEffect(() => { if (n < 2 || hover || reduce || !onScreen) return; const t = setTimeout(() => go((active + 1) % n), 8000); return () => clearTimeout(t); }, [active, n, hover, reduce, onScreen]);
  const playNow = () => { const v = vids.current[active]; if (!v) return; v.muted = muted; v.play().then(() => setTapToPlay(false)).catch(() => undefined); };

  return (
    <section className="section">
      <div className="container-x">
        <Reveal className="text-center"><p className="eyebrow justify-center">Aureson</p><h2 className="h-display mt-3 text-4xl sm:text-6xl">{title}</h2><p className="mx-auto mt-3 max-w-xl text-ink-500">{sub}</p></Reveal>
      </div>
      {videos === null ? <div className="container-x mt-8"><div className="skeleton aspect-video" /></div> : n === 0 ? null : (
        <div ref={wrap} className="relative mt-8" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
          <div ref={track} className="no-scrollbar relative flex snap-x snap-mandatory gap-4 overflow-x-auto px-[7%] sm:gap-6 md:px-[14%]" style={{ scrollbarWidth: 'none' }}>
            {videos.map((v, k) => (
              <div key={v.id} data-i={k} className={`relative aspect-video w-[86%] shrink-0 snap-center overflow-hidden rounded-[1.5rem] bg-ink transition-[transform,opacity,width,border-radius] duration-700 md:w-[72%] md:rounded-[2rem] ${k === active ? 'scale-100 opacity-100' : 'scale-[.94] opacity-60'}`}>
                {/* a poster shows at once; the file itself downloads only for the centred slide (and its neighbour's header), never for far slides */}
                <video ref={(el) => { vids.current[k] = el; }} src={onScreen || k === 0 ? (v.poster_url || videoPoster(v.video_url) ? (raw.includes(k) ? v.video_url : videoUrl(v.video_url)) : `${raw.includes(k) ? v.video_url : videoUrl(v.video_url)}#t=0.1`) : undefined} poster={v.poster_url ? imgUrl(v.poster_url, 1280) : videoPoster(v.video_url)}
                  muted loop playsInline disablePictureInPicture preload={!onScreen ? 'none' : k === active ? 'auto' : Math.abs(k - active) === 1 ? 'metadata' : 'none'}
                  onWaiting={() => setWaiting(k)} onPlaying={() => setWaiting((w) => (w === k ? null : w))} onCanPlay={() => setWaiting((w) => (w === k ? null : w))}
                  onError={() => { if (!raw.includes(k) && videoUrl(v.video_url) !== v.video_url) setRaw((r) => [...r, k]); else setBad((b) => (b.includes(k) ? b : [...b, k])); }} className="h-full w-full object-cover" aria-label={v.title || 'Aureson video'} />
                {k === active && waiting === k && !bad.includes(k) && <span role="status" className="absolute inset-0 grid place-items-center bg-ink/20"><span className="h-10 w-10 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-label="Loading video" /></span>}
                {k === active && tapToPlay && !bad.includes(k) && <button type="button" onClick={playNow} aria-label="Play video" className="absolute inset-0 grid place-items-center bg-ink/25"><span className="grid h-16 w-16 place-items-center rounded-full bg-white/90 text-ink shadow-lift"><Play size={26} fill="currentColor" /></span></button>}
                {bad.includes(k) && <span role="alert" className="absolute inset-x-4 bottom-4 rounded-xl bg-ink/70 px-3 py-2 text-center text-xs font-medium text-white">This video can’t be played on this device.</span>}
                {v.title && <span className="glass absolute bottom-4 left-4 rounded-full px-4 py-1.5 text-xs font-semibold">{v.title}</span>}
              </div>
            ))}
          </div>
          <div className="container-x mt-5 flex items-center justify-between">
            <div className="flex gap-2">{videos.map((v, k) => <button key={v.id} onClick={() => go(k)} aria-label={`Video ${k + 1}`} aria-current={k === active} className={`h-2 rounded-full transition-[width,background-color] duration-500 ${k === active ? 'w-8 bg-brand-500' : 'w-2 bg-ink/25'}`} />)}</div>
            <div className="flex gap-2">
              <button className="btn btn-ghost btn-sm !px-3" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
              {n > 1 && <><button className="btn btn-ghost btn-sm !px-3" onClick={() => go((active - 1 + n) % n)} aria-label="Previous video"><ChevronLeft size={16} /></button><button className="btn btn-ghost btn-sm !px-3" onClick={() => go((active + 1) % n)} aria-label="Next video"><ChevronRight size={16} /></button></>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- Reviews: continuous horizontal auto-scroll ---------------- */
export function ReviewsMarquee() {
  const title = useContent('reviews_title');
  const [list, setList] = useState<Review[] | null>(null);
  useEffect(() => { fetchReviews().then(setList).catch(() => setList([])); }, []);
  if (!list || list.length === 0) return null;
  let row = list; while (row.length < 8) row = [...row, ...list];
  const card = (r: Review, k: number) => (
    <article key={k} className="gloss-card mx-2.5 flex w-[18rem] shrink-0 flex-col sm:w-[21rem]">
      <div className="relative z-10 flex flex-1 flex-col p-5">
        {r.rating && <div className="flex gap-0.5 text-amber-500" role="img" aria-label={`${r.rating} out of 5`}>{Array.from({ length: r.rating }).map((_, s) => <Star key={s} size={14} fill="currentColor" />)}</div>}
        {r.title && <h3 className="mt-2 font-display text-sm font-semibold">{r.title}</h3>}
        {r.text && <p className="mt-2 line-clamp-5 text-sm leading-relaxed text-ink-600">“{r.text}”</p>}
        <div className="mt-auto flex items-center gap-3 pt-4">
          {r.photo_url ? <img src={imgUrl(r.photo_url, 120)} alt={`${r.customer_name}, customer`} loading="lazy" decoding="async" className="h-9 w-9 rounded-full object-cover" /> : <span className="btn-dark grid h-9 w-9 place-items-center rounded-full text-xs font-bold">{r.customer_name.slice(0, 1).toUpperCase()}</span>}
          <span className="text-sm font-semibold">{r.customer_name}</span>
        </div>
      </div>
    </article>
  );
  return (
    <section className="section !pt-4">
      <Reveal className="container-x mb-8 text-center"><p className="eyebrow justify-center">Reviews</p><h2 className="h-display mt-3 text-3xl sm:text-4xl">{title}</h2></Reveal>
      <div className="marquee"><div className="marquee-track" style={{ animationDuration: `${Math.max(30, row.length * 6)}s` }}>{[...row, ...row].map(card)}</div></div>
    </section>
  );
}

/* ---------------- Horizontal product rail (related products, new arrivals) ---------------- */
export function ProductRail({ products, title, eyebrow, action }: { products: Product[]; title: string; eyebrow?: string; action?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef({ down: false, x: 0, left: 0, moved: false });
  const by = (d: number) => ref.current?.scrollBy({ left: d * Math.max(280, (ref.current?.clientWidth ?? 600) * 0.8), behavior: 'smooth' });
  if (products.length === 0) return null;
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2 className="h-display mt-2 text-2xl sm:text-3xl">{title}</h2></div>
        <div className="flex items-center gap-2">{action}<button className="btn btn-ghost btn-sm hidden !px-3 sm:inline-flex" onClick={() => by(-1)} aria-label="Scroll left"><ChevronLeft size={18} /></button><button className="btn btn-ghost btn-sm hidden !px-3 sm:inline-flex" onClick={() => by(1)} aria-label="Scroll right"><ChevronRight size={18} /></button></div>
      </div>
      <div ref={ref} className="no-scrollbar -mx-4 mt-6 flex snap-x snap-proximity gap-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
        onPointerDown={(e) => { if (e.pointerType !== 'mouse') return; drag.current = { down: true, x: e.clientX, left: ref.current!.scrollLeft, moved: false }; }}
        onPointerMove={(e) => { const d = drag.current; if (!d.down) return; const dx = e.clientX - d.x; if (Math.abs(dx) > 5) d.moved = true; ref.current!.scrollLeft = d.left - dx; }}
        onPointerUp={() => { drag.current.down = false; }} onPointerLeave={() => { drag.current.down = false; }}
        onClickCapture={(e) => { if (drag.current.moved) { e.preventDefault(); e.stopPropagation(); drag.current.moved = false; } }}>
        {products.map((p) => <div key={p.id} className="w-[11.5rem] shrink-0 snap-start sm:w-60"><ProductCard p={p} /></div>)}
      </div>
    </div>
  );
}
