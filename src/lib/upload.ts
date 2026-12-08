import { supabase } from './supabase';
import { callFunction } from './api';

/** Longest side of an uploaded picture. Phones and cameras make 4000-6000 px files; a shop page never shows more than this. */
const MAX_EDGE = 2000;
/** Pictures at or under this size are left alone (already small). */
const SKIP_UNDER = 150_000;

/**
 * Makes a picture lighter before it is uploaded: scaled down to MAX_EDGE and saved as WebP (transparency is kept).
 * JPEG, PNG and WebP only (not GIF or SVG). If anything fails, or the result is not smaller, the original is used.
 */
export async function shrinkImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < SKIP_UNDER || typeof createImageBitmap === 'undefined') return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)); const h = Math.max(1, Math.round(bmp.height * k));
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'); if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, w, h); bmp.close?.();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.84));
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file; // older Safari cannot write WebP: keep the original
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' });
  } catch { return file; }
}

export interface VideoInfo { seconds: number; width: number; height: number; megabytes: number; mbps: number }
/** Reads a video file's length and size in the browser. Rejects when this browser cannot decode it (then visitors may not be able to either). */
export function inspectVideo(file: File): Promise<VideoInfo> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
    const done = () => { URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); };
    const timer = window.setTimeout(() => { done(); reject(new Error('timeout')); }, 15000);
    v.onloadedmetadata = () => { window.clearTimeout(timer); const seconds = v.duration || 0; const info = { seconds, width: v.videoWidth, height: v.videoHeight, megabytes: file.size / 1e6, mbps: seconds ? (file.size * 8) / seconds / 1e6 : 0 }; done(); resolve(info); };
    v.onerror = () => { window.clearTimeout(timer); done(); reject(new Error('unreadable')); };
    v.src = url;
  });
}

interface Signed { enabled: boolean; cloudName?: string; apiKey?: string; timestamp?: number; signature?: string; folder?: string; resourceType?: 'image' | 'video'; eager?: string; eagerAsync?: string }
let cloudStatus: Promise<boolean> | null = null;
/** Is Cloudinary set up (the three CLOUDINARY_ variables on the server)? Asked once; only an admin gets a real answer. */
export function cloudinaryOn(): Promise<boolean> {
  if (!cloudStatus) cloudStatus = callFunction<{ enabled: boolean }>('cloudinary-sign', { kind: 'status' }).then((r) => !!r.enabled).catch(() => false);
  return cloudStatus;
}

/** Straight from the browser to Cloudinary, with a signature the server made for this admin. Returns the https address of the file. */
async function uploadCloudinary(file: File, kind: 'image' | 'video'): Promise<string | null> {
  const sig = await callFunction<Signed>('cloudinary-sign', { kind });
  if (!sig.enabled || !sig.cloudName || !sig.apiKey || !sig.signature || !sig.timestamp) return null;
  const form = new FormData();
  form.append('file', file); form.append('api_key', sig.apiKey); form.append('timestamp', String(sig.timestamp)); form.append('signature', sig.signature); form.append('folder', sig.folder ?? 'aureson');
  if (sig.eager) { form.append('eager', sig.eager); form.append('eager_async', sig.eagerAsync ?? 'true'); }
  const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/${sig.resourceType ?? kind}/upload`, { method: 'POST', body: form });
  const out = (await res.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null;
  if (!res.ok || !out?.secure_url) throw new Error(out?.error?.message ? `Cloudinary: ${out.error.message}` : 'Cloudinary did not accept the file.');
  return out.secure_url;
}

/**
 * Uploads a picture or video and returns its public address.
 *  - Admin uploads of images and videos go to Cloudinary when it is set up (it resizes, converts and serves them from its CDN).
 *  - Everything else (customers' review photos, 3D models, or when Cloudinary is not set up) goes to a Supabase storage bucket.
 * Pictures going to Supabase are made lighter first, and every Supabase file is cached for a year (its name is unique).
 */
export async function uploadPublic(bucket: 'product-images' | 'review-media' | 'site-media' | 'product-media', original: File): Promise<string> {
  const kind = original.type.startsWith('video/') ? 'video' : original.type.startsWith('image/') && original.type !== 'image/svg+xml' ? 'image' : null;
  if (kind && bucket !== 'review-media' && (await cloudinaryOn())) {
    const up = await uploadCloudinary(kind === 'image' && original.size > 9_000_000 ? await shrinkImage(original) : original, kind); // Cloudinary's free plan takes pictures up to about 10 MB
    if (up) return up;
  }
  const file = await shrinkImage(original);
  const ext = (file.name.split('.').pop() || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 5).toLowerCase();
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false, cacheControl: '31536000' });
  if (error) throw new Error(error.message);
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
