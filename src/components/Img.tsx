import { useCallback, useState, type ImgHTMLAttributes } from 'react';
import { imgSrcSet, imgUrl } from '../../shared/media';

/*
 * The site's picture. It asks the CDN for the right size and format (shared/media.ts), loads lazily unless told it is above
 * the fold, offers the browser several sizes through srcset, and shows a soft shimmer until the file arrives, so the layout
 * never looks empty or jumps. Give it the frame's size with CSS (the usual `h-full w-full object-cover`).
 */
interface Props extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'loading' | 'width' | 'height'> {
  src: string | null | undefined;
  /** Width in px of the file requested as the plain `src`. Only Cloudinary addresses are resized; other addresses are used as they are. */
  w: number;
  /** Widths offered through srcset. Needs `sizes` to be useful. */
  widths?: number[];
  /** Above the fold (the banner, the first product photo): load at once with high priority instead of lazily. */
  eager?: boolean;
}

export default function Img({ src, w, widths, sizes, eager, className = '', alt, onLoad, onError, ...rest }: Props) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  // a picture that came from the browser cache can be complete before React attached onLoad
  const ref = useCallback((el: HTMLImageElement | null) => { if (el?.complete && el.naturalWidth > 0) setState('loaded'); }, []);
  if (!src) return null;
  return (
    <img ref={ref} src={imgUrl(src, w)} srcSet={widths ? imgSrcSet(src, widths) : undefined} sizes={widths ? sizes : undefined} alt={alt ?? ''}
      loading={eager ? 'eager' : 'lazy'} decoding="async" {...(eager ? { fetchpriority: 'high' } : {})} draggable={false}
      onLoad={(e) => { setState('loaded'); onLoad?.(e); }} onError={(e) => { setState('failed'); onError?.(e); }}
      className={`img-fade ${state === 'loaded' ? 'is-loaded' : state === 'failed' ? 'is-failed' : ''} ${className}`} {...rest} />
  );
}
