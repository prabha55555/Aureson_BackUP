import crypto from 'node:crypto';
import type { Handler } from './types.js';
import { adminClient, json, requireAdmin } from './_lib.js';
import { VIDEO_TX } from '../shared/media.js';

/** Cloudinary's upload signature: the parameters sorted by name as "a=1&b=2", the API secret added to the end, SHA-1. */
export function cloudinarySignature(params: Record<string, string | number>, secret: string): string {
  const base = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  return crypto.createHash('sha1').update(base + secret).digest('hex');
}

/**
 * Admin-only. The browser uploads straight to Cloudinary (big videos cannot pass through a Vercel function), but only
 * with a signature made here, so only a signed-in admin can upload and the API secret never leaves the server.
 * Body: { kind: 'status' | 'image' | 'video' }. Answers { enabled: false } until the three CLOUDINARY_ variables are set,
 * and the site then keeps using Supabase storage.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  try {
    if (!(await requireAdmin(adminClient(), event.headers))) return json(403, { error: 'Admins only.' });
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim(); const apiKey = process.env.CLOUDINARY_API_KEY?.trim(); const secret = process.env.CLOUDINARY_API_SECRET?.trim();
    if (!cloudName || !apiKey || !secret) return json(200, { enabled: false });
    const { kind } = JSON.parse(event.body || '{}') as { kind?: string };
    if (kind === 'status') return json(200, { enabled: true });
    if (kind !== 'image' && kind !== 'video') return json(400, { error: 'kind must be image or video.' });
    const timestamp = Math.floor(Date.now() / 1000);
    const params: Record<string, string | number> = { folder: 'aureson', timestamp };
    if (kind === 'video') { params.eager = VIDEO_TX; params.eager_async = 'true'; }   // prepare the light version straight away
    return json(200, { enabled: true, cloudName, apiKey, timestamp, signature: cloudinarySignature(params, secret), folder: 'aureson', resourceType: kind, ...(kind === 'video' ? { eager: VIDEO_TX, eagerAsync: 'true' } : {}) });
  } catch (e) {
    console.error('cloudinary-sign failed', e);
    return json(500, { error: 'Could not prepare the upload.' });
  }
};
