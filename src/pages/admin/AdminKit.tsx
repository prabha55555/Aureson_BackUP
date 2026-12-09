import { useState } from 'react';
import { Upload } from 'lucide-react';
import { cloudinaryOn, inspectVideo, uploadPublic } from '../../lib/upload';
import { imgUrl } from '../../../shared/media';

/** Image / video picker: upload to the public site-media bucket or paste a URL. */
export function MediaField({ label, value, onChange, accept = 'image/*', hint }: { label: string; value: string; onChange: (url: string) => void; accept?: string; hint?: string }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [warn, setWarn] = useState('');
  const isVideo = accept.includes('video');
  const pick = async (f?: File) => {
    if (!f) return; setBusy(true); setErr(''); setWarn('');
    try {
      if (isVideo) {
        // check the clip first: a file this browser cannot read will not play for visitors either, and a heavy one makes the site slow
        let info; try { info = await inspectVideo(f); } catch { throw new Error('This browser cannot read that video. Save it as MP4 (H.264 video, AAC audio) and upload it again.'); }
        if (await cloudinaryOn()) { if (info.megabytes > 100) throw new Error(`This video is ${info.megabytes.toFixed(0)} MB. Cloudinary's free plan takes videos up to about 100 MB: shorten or compress it first.`); }
        else if (info.mbps > 6 || info.megabytes > 25) setWarn(`This video is ${info.megabytes.toFixed(0)} MB (about ${info.mbps.toFixed(0)} Mbit/s). It will load slowly, and on a phone it may stall. For the website, export it at 1280 × 720, about 2 to 3 Mbit/s (under 10 MB), as MP4 (H.264 + AAC), then upload that file.`);
      }
      onChange(await uploadPublic('site-media', f));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div>
      <label className="label">{label}</label>
      <div className="flex flex-wrap items-center gap-3">
        {value && (isVideo ? <video src={value} className="h-16 rounded-lg" muted /> : <img src={imgUrl(value, 240)} alt="" className="h-16 max-w-40 rounded-lg bg-cement-100 object-contain" />)}
        <label className="btn btn-ghost btn-sm cursor-pointer"><Upload size={14} /> {busy ? 'Uploading…' : 'Upload'}<input type="file" accept={accept} className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {value && <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => onChange('')}>Remove</button>}
      </div>
      <input className="field mt-2 !py-2 text-xs" placeholder="…or paste a URL" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label} URL`} />
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
      {warn && <p role="status" className="mt-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{warn}</p>}
      {err && <p role="alert" className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  );
}
export const Saved = ({ msg }: { msg: string }) => <span role="status" className="text-sm font-medium text-brand-600">{msg}</span>;
