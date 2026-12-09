// Pincode helper for the "Check delivery" box. Tamil Nadu pincodes run 600001-643xxx; this is an approximation
// (a few Puducherry codes share the range), so the real charge is always confirmed at checkout from the chosen state.
export const isValidPincode = (p: string) => /^[1-9]\d{5}$/.test(p.trim());
export function isTamilNaduPincode(p: string): boolean {
  if (!isValidPincode(p)) return false;
  const n = Number(p.trim()); return n >= 600000 && n <= 643999;
}
/**
 * True when the pincode and the state cannot both be right, judged from the pincode alone (no lookup service needed).
 * Shipping costs one rate in Tamil Nadu and another everywhere else, so the mistake that changes the price is "Tamil Nadu or not".
 * Every Tamil Nadu pincode lies in 600001-643999, and nowhere else in that range is outside Tamil Nadu and Puducherry.
 * So: Tamil Nadu chosen with a pincode from elsewhere, or a Tamil Nadu pincode with another state chosen (Puducherry excepted).
 */
export function pincodeStateConflict(pin: string, state: string): boolean {
  if (!isValidPincode(pin) || !state) return false;
  const inTn = isTamilNaduPincode(pin);
  return state === 'Tamil Nadu' ? !inTn : inTn && state !== 'Puducherry';
}
export interface Eta { minDays: number; maxDays: number }
export const DEFAULT_ETA = { tn: { minDays: 2, maxDays: 4 }, india: { minDays: 4, maxDays: 8 } };
export function parseEta(text: string, fallback: Eta): Eta {
  const m = /^\s*(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*$/.exec(text);
  if (!m) return fallback; const a = Number(m[1]); const b = Number(m[2]);
  return a >= 0 && b >= a ? { minDays: a, maxDays: b } : fallback;
}
