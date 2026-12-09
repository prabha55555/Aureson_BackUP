import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { fetchBanners } from '../lib/api';
import type { Banner } from '../lib/types';
import { imgSrcSet, imgUrl } from '../../shared/media';
import BannerArt from './BannerArt';

/*
 * Home banner slider. 21:9 on desktop and tablet, 9:16 on phones. Images only; the whole banner links to /shop.
 *  - Moves by itself every INTERVAL ms and loops forever. It is not switched off for visitors who ask their system for reduced
 *    motion (Framer Motion then swaps the slide for a plain cross-fade); they can use the pause button.
 *  - Pauses while a mouse rests on it, while it has keyboard focus (not after a mouse click on one of its buttons), while it is being dragged, while it is off screen or the
 *    tab is hidden, and when the visitor presses the pause button. A touch never pauses it (a tap does not "hover").
 *  - Previous / next buttons (from 640 px), clickable dots with a progress fill, arrow keys, and swipe or drag on any device.
 *  - The next two slides are fetched ahead of time, so a slide never arrives blank. The banner list is kept in localStorage and
 *    the first banner's picture is preloaded from index.html on repeat visits, so it can start loading before the app has booted.
 */
const INTERVAL = 5000;
const DESKTOP_W = [1000, 1400, 1800, 2400];
const MOBILE_W = [480, 720, 900, 1200];
const DESKTOP_SIZES = '(min-width: 1280px) 1280px, 100vw';
const MOBILE_SIZES = '100vw';
const CACHE_KEY = 'aureson:banners:v1';
const PRELOAD_KEY = 'aureson:banner-preload:v1';   // read by the small script in index.html

/** The picture addresses for one banner: the same strings feed the <picture>, the ahead-of-time fetch and the index.html preload. */
export function bannerSources(b: Banner) {
  const wide = b.desktop_url || b.mobile_url; const tall = b.mobile_url || b.desktop_url;
  const desktopSrc = imgUrl(wide, 1800); const mobileSrc = imgUrl(tall, 900);
  return { desktopSrc, desktopSet: imgSrcSet(wide, DESKTOP_W) ?? desktopSrc, mobileSrc, mobileSet: imgSrcSet(tall, MOBILE_W) ?? mobileSrc };
}

function readCache(): Banner[] | null {
  try { const v = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); return Array.isArray(v) && v.length ? (v as Banner[]) : null; } catch { return null; }
}
function writeCache(list: Banner[]) {
  try {
    if (!list.length) { localStorage.removeItem(CACHE_KEY); localStorage.removeItem(PRELOAD_KEY); return; }
    localStorage.setItem(CACHE_KEY, JSON.stringify(list));
    const s = bannerSources(list[0]);
    localStorage.setItem(PRELOAD_KEY, JSON.stringify([
      { media: '(max-width: 639px)', href: s.mobileSrc, srcset: s.mobileSet, sizes: MOBILE_SIZES },
      { media: '(min-width: 640px)', href: s.desktopSrc, srcset: s.desktopSet, sizes: DESKTOP_SIZES },
    ]));
  } catch { /* storage full or blocked: the slider works without it */ }
}

const slide = {
  enter: (d: number) => ({ x: `${d * 100}%`, opacity: 1 }),
  center: { x: 0, opacity: 1 },
  exit: (d: number) => ({ x: `${d * -28}%`, opacity: 0 }),
};

export default function BannerCarousel() {
  const [banners, setBanners] = useState<Banner[] | null>(() => readCache());
  const [index, setIndex] = useState(0); const [dir, setDir] = useState<1 | -1>(1);
  const [userPaused, setUserPaused] = useState(false); const [hover, setHover] = useState(false); const [focus, setFocus] = useState(false); const [dragging, setDragging] = useState(false);
  const [visible, setVisible] = useState(true); const [tabHidden, setTabHidden] = useState(false);
  const root = useRef<HTMLElement>(null); const dragged = useRef(false);

  useEffect(() => { let on = true; fetchBanners().then((l) => { if (on) { setBanners(l); writeCache(l); } }).catch(() => { if (on) setBanners((b) => b ?? []); }); return () => { on = false; }; }, []);
  const n = banners?.length ?? 0;
  const i = n ? index % n : 0;

  useEffect(() => { // only run while the slider is on screen
    const el = root.current; if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    io.observe(el); return () => io.disconnect();
  }, []);
  useEffect(() => { const on = () => setTabHidden(document.hidden); document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on); }, []);

  const go = useCallback((d: 1 | -1) => { setDir(d); setIndex((x) => (n ? (x + d + n) % n : 0)); }, [n]);
  const goTo = (k: number) => { if (k === i) return; setDir(k > i ? 1 : -1); setIndex(k); };

  const playing = n > 1 && !userPaused && !hover && !focus && !dragging && visible && !tabHidden;
  useEffect(() => { // each slide gets its full time after any change (manual move, pause ended, tab came back)
    if (!playing) return;
    const t = window.setTimeout(() => go(1), INTERVAL); return () => window.clearTimeout(t);
  }, [playing, i, go]);

  useEffect(() => { // fetch the next two slides' pictures ahead of time, in the size this screen will use
    if (!banners || n < 2) return;
    const wide = window.matchMedia('(min-width: 640px)').matches;
    for (const k of [1, 2]) {
      if (k >= n) break;
      const s = bannerSources(banners[(i + k) % n]); const im = new Image();
      im.sizes = wide ? DESKTOP_SIZES : MOBILE_SIZES; im.srcset = wide ? s.desktopSet : s.mobileSet; im.src = wide ? s.desktopSrc : s.mobileSrc;
    }
  }, [banners, i, n]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    setDragging(false); window.setTimeout(() => { dragged.current = false; }, 60);
    if (n < 2) return;
    if (info.offset.x < -60 || info.velocity.x < -500) go(1); else if (info.offset.x > 60 || info.velocity.x > 500) go(-1);
  };
  const onKeyDown = (e: React.KeyboardEvent) => { if (n < 2) return; if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } };

  const b = banners?.[i]; const s = b ? bannerSources(b) : null;
  return (
    <section ref={root} className="container-x" aria-label="Featured banners" aria-roledescription="carousel">
      <div className="relative" onKeyDown={onKeyDown}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(true); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHover(false); }}
        onFocus={(e) => { if (e.target.matches(':focus-visible')) setFocus(true); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false); }}>
        <div className="relative aspect-[9/16] overflow-hidden rounded-[1.75rem] bg-moon-200 shadow-lift sm:aspect-[21/9] sm:rounded-[2.25rem]" aria-live={playing ? 'off' : 'polite'}>
          {banners === null ? <div className="skeleton absolute inset-0 !rounded-none" /> : n === 0 ? (
            <Link to="/shop" aria-label="Shop the wears" className="absolute inset-0 block bg-cement-200"><BannerArt /></Link>
          ) : (
            <AnimatePresence initial={false} custom={dir}>
              <motion.div key={b!.id} custom={dir} variants={slide} initial="enter" animate="center" exit="exit" transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}`}
                drag={n > 1 ? 'x' : false} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.22} dragMomentum={false}
                onDragStart={() => { dragged.current = true; setDragging(true); }} onDragEnd={onDragEnd} style={{ touchAction: 'pan-y' }} className="absolute inset-0">
                <Link to="/shop" draggable={false} onClickCapture={(e) => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); } }} className="block h-full w-full">
                  <picture className="block h-full w-full">
                    <source media="(min-width: 640px)" srcSet={s!.desktopSet} sizes={DESKTOP_SIZES} />
                    <img src={s!.mobileSrc} srcSet={s!.mobileSet} sizes={MOBILE_SIZES} alt={b!.alt || 'Aureson Apparels banner'} draggable={false} decoding="async"
                      {...(i === 0 ? { fetchpriority: 'high' } : {})} className="pointer-events-none h-full w-full select-none object-cover" />
                  </picture>
                  <span className="sr-only">: shop the range</span>
                </Link>
              </motion.div>
            </AnimatePresence>
          )}
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/15 to-transparent" />
        </div>

        {n > 1 && (<>
          <button type="button" onClick={() => go(-1)} aria-label="Previous banner" className="btn btn-ghost btn-sm absolute inset-y-0 left-3 z-10 my-auto hidden h-9 !px-3 sm:inline-flex"><ChevronLeft size={18} /></button>
          <button type="button" onClick={() => go(1)} aria-label="Next banner" className="btn btn-ghost btn-sm absolute inset-y-0 right-3 z-10 my-auto hidden h-9 !px-3 sm:inline-flex"><ChevronRight size={18} /></button>
          <div className="pointer-events-none absolute inset-x-0 bottom-2 z-10 flex justify-center sm:bottom-3">
            <div className="pointer-events-auto flex items-center rounded-full bg-ink/30 px-1.5">
              {banners!.map((x, k) => (
                <button key={x.id} type="button" onClick={() => goTo(k)} aria-label={`Show banner ${k + 1} of ${n}`} aria-current={k === i ? 'true' : undefined} className="group grid h-6 place-items-center px-1">
                  <span className={`relative block h-2 overflow-hidden rounded-full transition-[width,background-color] duration-500 ${k === i ? 'w-8 bg-white/45' : 'w-2 bg-white/75 group-hover:bg-white'}`}>
                    {k === i && <span key={`${playing ? 'run' : 'idle'}-${i}`} className={`absolute inset-0 rounded-full bg-brand-500 ${playing ? 'banner-fill' : ''}`} style={{ '--banner-ms': `${INTERVAL}ms` } as CSSProperties} />}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <button type="button" onClick={() => setUserPaused((p) => !p)} aria-label={userPaused ? 'Play the banner slideshow' : 'Pause the banner slideshow'}
            className="absolute bottom-1.5 right-3 z-10 grid h-8 w-8 place-items-center rounded-full bg-ink/35 text-white transition hover:bg-ink/60 sm:bottom-2.5 sm:right-4">
            {userPaused ? <Play size={13} fill="currentColor" aria-hidden /> : <Pause size={13} fill="currentColor" aria-hidden />}
          </button>
        </>)}
      </div>
    </section>
  );
}
