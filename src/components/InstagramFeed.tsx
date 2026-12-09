import Img from './Img';
import { imgUrl, videoUrl } from '../../shared/media';
import { useEffect, useState } from 'react';
import { Instagram, Play } from 'lucide-react';
import { Reveal, Stagger, Item } from './motion';
import { useContent, useContentList, useSite } from '../lib/content';

interface Post { image?: string; video?: string; link?: string }

/** The home page shows this section twice (top and bottom), so the automatic feed is fetched once and shared. */
let feedRequest: Promise<Post[]> | null = null;
function loadFeed(): Promise<Post[]> {
  if (!feedRequest) feedRequest = fetch('/api/instagram-feed').then((r) => (r.ok ? r.json() : { items: [] })).then((j: { items?: Post[] }) => j.items ?? []).catch(() => []);
  return feedRequest;
}
/** Instagram grid. Every tile (image or video) opens the post, or the Instagram profile when no post link is set.
 *  Uses the automatic feed when INSTAGRAM_ACCESS_TOKEN is set, otherwise the posts added in Admin → Site content. */
export default function InstagramFeed() {
  const manual = useContentList<Post>('instagram_posts').filter((p) => p.image || p.video);
  const title = useContent('instagram_title'); const site = useSite();
  const [auto, setAuto] = useState<Post[]>([]);
  useEffect(() => { let on = true; loadFeed().then((items) => { if (on) setAuto(items); }); return () => { on = false; }; }, []);
  const posts = (auto.length ? auto : manual).slice(0, 8);
  if (!posts.length) return null;
  const profile = `https://instagram.com/${site.instagram}`;
  return (
    <section className="section" aria-label="Instagram">
      <div className="container-x">
        <Reveal className="text-center"><p className="eyebrow justify-center">@{site.instagram}</p><h2 className="h-display mt-3 text-3xl sm:text-4xl">{title}</h2></Reveal>
        <Stagger className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {posts.map((p, i) => (
            <Item key={i}>
              <a href={p.link || profile} target="_blank" rel="noopener noreferrer" className="zoom-wrap group relative block aspect-square overflow-hidden rounded-2xl bg-pearl-100 shadow-gloss" aria-label={`${p.video ? 'Instagram video' : 'Instagram post'} ${i + 1}, opens on Instagram`}>
                {p.video
                  ? <video src={videoUrl(p.video)} poster={imgUrl(p.image, 480)} muted loop playsInline autoPlay preload="metadata" className="h-full w-full object-cover" />
                  : <Img src={p.image} w={480} widths={[240, 480, 720]} sizes="(min-width: 640px) 25vw, 50vw" alt="" className="h-full w-full object-cover" />}
                {p.video && <span className="absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-ink/60 text-white"><Play size={13} fill="currentColor" /></span>}
                <span className="absolute inset-0 grid place-items-center bg-ink/0 text-white opacity-0 transition duration-300 group-hover:bg-ink/40 group-hover:opacity-100"><Instagram size={28} /></span>
              </a>
            </Item>
          ))}
        </Stagger>
        <div className="mt-6 text-center"><a href={profile} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">Follow @{site.instagram}</a></div>
      </div>
    </section>
  );
}
