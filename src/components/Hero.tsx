import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useContent } from '../lib/content';
import { imgUrl } from '../../shared/media';

const EASE = [0.22, 1, 0.36, 1] as const;

/** One diagonal band for the stripes: x = c - SLOPE * y, between the heights y1 and y2 (a flat cut where it stops). */
const SLOPE = 0.72;
const H = 858;
const band = (c1: number, c2: number, y1 = 0, y2 = H) =>
  [[c1 - SLOPE * y1, y1], [c2 - SLOPE * y1, y1], [c2 - SLOPE * y2, y2], [c1 - SLOPE * y2, y2]].map((p) => p.join(',')).join(' ');

/** The decorative stripes on the right, drawn as vector shapes so they stay sharp at any size. */
function Stripes() {
  return (
    <svg aria-hidden className="hero5-stripes" viewBox={`0 0 420 ${H}`} preserveAspectRatio="xMaxYMin slice">
      <defs>
        <linearGradient id="h5-silver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f4f4f6" /><stop offset="1" stopColor="#c4c4c8" /></linearGradient>
        <linearGradient id="h5-grey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8e8e92" /><stop offset="1" stopColor="#d2d2d4" /></linearGradient>
        <linearGradient id="h5-red" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff2a33" /><stop offset="1" stopColor="#a8111a" /></linearGradient>
        <linearGradient id="h5-dark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b2b2f" /><stop offset="1" stopColor="#8b8b8f" /></linearGradient>
      </defs>
      <polygon points={band(430, 505)} fill="#fff" opacity=".55" />
      <polygon points={band(505, 548)} fill="url(#h5-silver)" />
      <polygon points={band(548, 582)} fill="url(#h5-grey)" />
      <polygon points={band(582, 637, 0, 430)} fill="url(#h5-red)" />
      <polygon points={band(637, 765)} fill="url(#h5-dark)" />
      <polygon points={band(765, 782)} fill="#fff" opacity=".6" />
      <polygon points={band(782, 818, 0, 660)} fill="url(#h5-red)" opacity=".92" />
    </svg>
  );
}

/**
 * First screen, "Sport". The look is drawn by the page (a light concrete wall, the big brand "A", silver, red and dark
 * stripes, a floor, red slashes in the corner), so it is always crisp. Only the models are a picture: Admin → Content →
 * Home → "Hero picture" (best as a transparent PNG/WebP), and /hero-models.webp until one is uploaded.
 * The words (headline, sentence) are the site's own content.
 */
export default function Hero() {
  const title = useContent('hero_title'); const sub = useContent('hero_sub'); const upload = useContent('hero_image');
  const models = upload || '/hero-models.webp';
  // the first word that ends a sentence ("Tiruppur.") is the red one; with no full stop, the last word is
  const words = title.split(' ');
  let hot = words.findIndex((w) => /[.!?]$/.test(w));
  if (hot < 0) hot = words.length - 1;

  return (
    <section className="hero5" aria-label="Welcome">
      <div aria-hidden className="hero5-bg"><span className="hero5-A" /><span className="hero5-floor" /></div>
      <Stripes />
      <span aria-hidden className="hero5-slash hero5-slash-a" />
      <span aria-hidden className="hero5-slash hero5-slash-b" />
      <div className={`hero5-people${upload ? ' is-upload' : ''}`}>
        <span aria-hidden className="hero5-shadow" />
        <motion.img initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.15, ease: EASE }} src={imgUrl(models, 1100)} alt="Models wearing black Aureson Apparels sportswear" {...{ fetchpriority: 'high' }} decoding="async" className="hero5-models" />
      </div>
      <div className="container-x hero5-copy">
        <div className="max-w-xl lg:max-w-[34rem]">
          <span aria-hidden className="hero5-mark"><i /><i /></span>
          <h1 id="hero-title" className="hero5-title mt-5 max-w-[7.4em]">
            {words.map((w, i) => (
              <motion.span key={i} initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.05 + i * 0.07, ease: EASE }} className={`inline-block pr-[.28em] ${i === hot ? 'text-brand-500' : ''}`}>{w}</motion.span>
            ))}
          </h1>
          <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.3, ease: EASE }} className="hero5-sub mt-7 max-w-lg">{sub}</motion.p>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.4, ease: EASE }} className="mt-8 flex flex-wrap gap-3">
            <Link to="/shop" className="btn btn-primary !px-7 !py-3.5 text-base">Shop the collection <ArrowRight size={18} /></Link>
            <Link to="/custom-tshirts" className="btn !border-[1.5px] !border-ink/70 !bg-transparent !px-7 !py-3.5 text-base !text-ink hover:!bg-ink hover:!text-white">Design a custom tee</Link>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
