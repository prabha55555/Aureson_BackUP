import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCategories } from '../lib/api';
import type { Category } from '../lib/types';
import { garmentFor, ProductArt } from '../lib/placeholder';
import { Reveal } from './motion';
import Img from './Img';

/*
 * Home: one tile per category, each showing the garment (an uploaded category image when Admin has set one, otherwise a reference
 * illustration). A tile opens the Services page with that garment's information shown above the Bulk orders section
 * (/services?garment=<slug>, see GarmentInfo). Hidden until categories load, so nothing flashes.
 * Layout: two tiles per row on phones, three from 640 px, five from 1024 px. A lone last tile on a phone is centred.
 */
const COLOURS = ['Red', 'Black', 'White', 'Navy', 'Grey', 'Maroon', 'Royal Blue'];
const LONE_LAST = 'max-sm:[&:last-child:nth-child(odd)]:col-span-2 max-sm:[&:last-child:nth-child(odd)]:w-[calc(50%-.375rem)] max-sm:[&:last-child:nth-child(odd)]:justify-self-center';

export default function ShopByGarment() {
  const [cats, setCats] = useState<Category[] | null>(null);
  useEffect(() => { fetchCategories().then(setCats).catch(() => setCats([])); }, []);
  if (!cats || cats.length === 0) return null;
  return (
    <section className="section !pt-4" aria-label="Shop by garment">
      <div className="container-x">
        <Reveal><p className="eyebrow">Our range</p><h2 className="h-display mt-2 text-3xl sm:text-4xl">Shop by garment</h2></Reveal>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {cats.slice(0, 15).map((c, i) => {
            const kind = garmentFor({ name: c.name, categoryName: c.name, categorySlug: c.slug, bodyPart: c.body_part });
            return (
              <Link key={c.id} to={`/services?garment=${encodeURIComponent(c.slug)}`} aria-label={`${c.name}: see details`} className={`gloss-card group flex flex-col ${LONE_LAST}`}>
                <div className="zoom-wrap relative aspect-square bg-mint-100">
                  <div className="absolute inset-0">
                    {c.image_url
                      ? <Img src={c.image_url} w={640} widths={[320, 480, 640]} sizes="(min-width: 1024px) 20vw, (min-width: 640px) 33vw, 50vw" alt={c.name} className="h-full w-full object-cover" />
                      : <div className="grid h-full place-items-center p-3"><ProductArt kind={kind} color={COLOURS[i % COLOURS.length]} label={c.name} /></div>}
                  </div>
                </div>
                <p className="relative z-10 flex flex-1 items-center justify-center px-2 py-2.5 text-center font-display text-[13px] font-semibold leading-snug sm:px-3 sm:py-3 sm:text-sm">{c.name}</p>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
