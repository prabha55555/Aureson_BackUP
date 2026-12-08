// How pictures and videos are delivered. Used by the admin upload, the server and the shop pages.
// Files uploaded to Cloudinary are served through its CDN with the size and format chosen in the address (the part
// after /upload/). Files that are not on Cloudinary (older uploads on Supabase, pasted links) are used exactly as they are.

/** The one video version visitors get: H.264 MP4, at most 1280 px wide, quality chosen automatically. The server asks Cloudinary
 *  to prepare it right after upload (eager), so the first visitor does not wait for it. */
export const VIDEO_TX = 'c_limit,w_1280,q_auto:good,vc_h264,f_mp4';

const CLD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload\/)(.+)$/;
export const isCloudinary = (url: string | null | undefined): boolean => !!url && CLD.test(url);

/** Puts a transformation into a Cloudinary address. Any other address is returned unchanged. */
export function cld(url: string | null | undefined, tx: string): string {
  if (!url) return '';
  const m = url.match(CLD);
  return m ? `${m[1]}${tx}/${m[2]}` : url;
}
/** A picture at most `w` px wide, in the best format the browser supports (AVIF/WebP), at automatic quality. */
export const imgUrl = (url: string | null | undefined, w: number): string => cld(url, `f_auto,q_auto,c_limit,w_${w}`);
/** srcset for a picture, or undefined when the address is not on Cloudinary (then the plain src is used). */
export const imgSrcSet = (url: string | null | undefined, widths: number[]): string | undefined =>
  isCloudinary(url) ? widths.map((w) => `${imgUrl(url, w)} ${w}w`).join(', ') : undefined;
/** The light version of an uploaded video. */
export const videoUrl = (url: string): string => cld(url, VIDEO_TX);
/** A still from the start of a Cloudinary video, used as its poster. Undefined for videos that are not on Cloudinary. */
export function videoPoster(url: string, w = 1280): string | undefined {
  const m = url.match(CLD); if (!m || !m[1].includes('/video/')) return undefined;
  return `${m[1]}so_0,f_jpg,q_auto,c_limit,w_${w}/${m[2].replace(/\.[a-z0-9]+$/i, '')}.jpg`;
}
/** The picture used in link previews (WhatsApp, Facebook, Google): a JPEG, at most 1200 px wide, because some of them cannot show AVIF or WebP. */
export const ogUrl = (url: string | null | undefined): string => cld(url, 'f_jpg,q_auto,c_limit,w_1200');
