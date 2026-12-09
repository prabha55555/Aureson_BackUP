import { INDIAN_STATES } from '../../shared/shipping';
import { isTamilNaduPincode, isValidPincode } from '../../shared/delivery';

/*
 * Pincode -> city and state, from India Post's public data (api.postalpincode.in).
 *  - resolvePincode() says exactly what happened: found, not found (the pincode does not exist), or unavailable (the service
 *    did not answer), because the checkout must treat those three differently. It never guesses a state.
 *  - Only a successful answer is remembered. A failed or missing one is asked again next time.
 *  - applyPinResult() decides what goes into the city and state boxes: it fills what is empty or was filled by an earlier
 *    lookup, never overwrites what the customer typed or chose, and takes back an earlier fill that no longer fits.
 */
export interface PinInfo { state: string | null; city: string | null; fromLookup: boolean }
export type PinResult =
  | { status: 'found'; state: string | null; stateName: string; city: string; areas: string[] }   // state is null when India Post's name matches none of ours
  | { status: 'not_found' }
  | { status: 'unavailable' };

const norm = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
export function matchState(name: string): string | null {
  const n = norm(name);
  const hit = INDIAN_STATES.find((s) => norm(s) === n);
  if (hit) return hit;
  if (n.includes('dadra') || n.includes('daman')) return 'Dadra and Nagar Haveli and Daman and Diu';
  if (n.includes('andaman')) return 'Andaman and Nicobar Islands';
  if (n.includes('jammu')) return 'Jammu and Kashmir';
  if (n.includes('pondicherry') || n.includes('puduchery')) return 'Puducherry';
  if (n.includes('orissa')) return 'Odisha';
  if (n.includes('uttaranchal')) return 'Uttarakhand';
  if (n.includes('delhi')) return 'Delhi';
  if (n.includes('chattisgarh')) return 'Chhattisgarh';
  if (n.includes('telengana')) return 'Telangana';
  return null;
}

/** "COIMBATORE" -> "Coimbatore"; anything already in mixed case is left as it is. */
const tidy = (s: string) => { const t = s.trim().replace(/\s+/g, ' '); return t && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) : t; };
const commonest = (xs: string[]) => { const n = new Map<string, number>(); for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1); return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; };

/** Reads India Post's reply (an array whose first item has Status and PostOffice). Anything it does not recognise counts as "unavailable", never as "not found". */
export function parsePostalResponse(json: unknown): PinResult {
  const first = Array.isArray(json) ? (json[0] as { Status?: unknown; PostOffice?: unknown } | undefined) : undefined;
  if (!first || typeof first !== 'object') return { status: 'unavailable' };
  if (first.Status === 'Success' && Array.isArray(first.PostOffice) && first.PostOffice.length) {
    const offices = (first.PostOffice as { Name?: string; District?: string; State?: string }[]).filter((o) => o && typeof o === 'object');
    const stateName = tidy(commonest(offices.map((o) => String(o.State ?? '').trim()).filter(Boolean)));
    const city = tidy(commonest(offices.map((o) => String(o.District ?? '').trim()).filter(Boolean)));
    if (!stateName && !city) return { status: 'unavailable' };
    const areas = [...new Set(offices.map((o) => tidy(String(o.Name ?? ''))).filter(Boolean))].slice(0, 12);
    return { status: 'found', state: stateName ? matchState(stateName) : null, stateName, city, areas };
  }
  if (first.Status === 'Error' || (first.Status === 'Success' && !first.PostOffice)) return { status: 'not_found' };
  return { status: 'unavailable' };
}

const known = new Map<string, Extract<PinResult, { status: 'found' }>>();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function resolvePincode(pin: string): Promise<PinResult> {
  const p = pin.trim();
  if (!isValidPincode(p)) return { status: 'not_found' };
  const hit = known.get(p); if (hit) return hit;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
      const res = await fetch(`https://api.postalpincode.in/pincode/${p}`, { signal: ctl.signal }).finally(() => clearTimeout(t));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const r = parsePostalResponse(await res.json());
      if (r.status === 'found') known.set(p, r);
      if (r.status !== 'unavailable') return r;
    } catch { /* the service did not answer: try once more */ }
    if (attempt === 0) await wait(450);
  }
  return { status: 'unavailable' };
}

/** For the product page's "Check delivery" box: found gives the verified answer; not found is null; unavailable falls back to a Tamil Nadu range guess, marked as unverified. Nothing is cached from a failure. */
export async function lookupPincode(pin: string): Promise<PinInfo | null> {
  const p = pin.trim(); if (!isValidPincode(p)) return null;
  const r = await resolvePincode(p);
  if (r.status === 'found') return { state: r.state, city: r.city || null, fromLookup: true };
  if (r.status === 'not_found') return null;
  return { state: isTamilNaduPincode(p) ? 'Tamil Nadu' : null, city: null, fromLookup: false };
}

/* ---- what goes into the city and state boxes ---- */
export interface AddrFill { city: string; state: string }
/** What the last lookup put into each box ('' = it put nothing there, or the customer has since changed it). */
export type FillMemo = AddrFill;
/** A box is ours to change when it is empty or still shows exactly what the last lookup put there. Anything else is the customer's own entry. */
const take = (current: string, memo: string, fresh: string | null): { value: string; memo: string } =>
  current === '' || (memo !== '' && current === memo) ? { value: fresh ?? '', memo: fresh ?? '' } : { value: current, memo: '' };
/**
 * `result` is a lookup answer, or null when there is no trustworthy answer (the pincode is incomplete, unknown, or the service is down).
 * With no answer, an earlier automatic fill is taken back (it belonged to a different pincode); the customer's own entries stay.
 */
export function applyPinResult(current: AddrFill, memo: FillMemo, result: PinResult | null): { next: AddrFill; memo: FillMemo } {
  const found = result && result.status === 'found' ? result : null;
  const city = take(current.city, memo.city, found?.city || null);
  const state = take(current.state, memo.state, found?.state ?? null);
  return { next: { city: city.value, state: state.value }, memo: { city: city.memo, state: state.memo } };
}
