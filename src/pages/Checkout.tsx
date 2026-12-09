import Select from '../components/Select';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, TriangleAlert } from 'lucide-react';
import { PageHero, Empty } from '../components/ui';
import { priceCart, useCart, type CartLine } from '../lib/cart';
import { useAuth } from '../lib/auth';
import { callFunction, fetchSetting } from '../lib/api';
import { inr } from '../lib/format';
import { SITE } from '../lib/config';
import { applyPinResult, resolvePincode, type FillMemo, type PinResult } from '../lib/pincode';
import { track } from '../lib/analytics';
import { useSeo } from '../lib/seo';
import { computeShipping, DEFAULT_SHIPPING, INDIAN_STATES, type ShippingConfig } from '../../shared/shipping';
import { isValidPincode, pincodeStateConflict } from '../../shared/delivery';

declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void } } }

function loadRazorpay(): Promise<boolean> {
  return new Promise((res) => {
    if (window.Razorpay) return res(true);
    const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => res(true); s.onerror = () => res(false); document.body.appendChild(s);
  });
}
interface CreateRes { orderId: string; orderNumber: string; razorpayOrderId: string; amountPaise: number; keyId: string }

// Razorpay Checkout payment methods offered on the site. Cash on delivery is never offered.
// EMI and Pay Later only appear when they are switched on in the Razorpay dashboard and the order is eligible.
const RAZORPAY_METHODS = { upi: true, card: true, netbanking: true, wallet: true, emi: true, paylater: true };

type PinUi = { s: 'idle' } | { s: 'loading'; pin: string } | { s: 'done'; pin: string; r: PinResult };

/** The visible answer to "what did the pincode say?": checking, found (with what was filled in), not found, or the service did not answer. */
function PinStatus({ ui }: { ui: PinUi }) {
  const box = 'flex items-start gap-2 rounded-xl px-3 py-2 text-sm';
  return (
    <div id="pin-status" role="status" aria-live="polite" className="min-h-[3rem] self-end">
      {ui.s === 'idle' && <p className="py-2 text-xs text-ink-500">Enter your 6-digit pincode. We fill in your city and state.</p>}
      {ui.s === 'loading' && <p className={`${box} bg-cement-100 text-ink-600`}><span aria-hidden className="mt-0.5 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-ink/20 border-t-brand-500" />Checking pincode {ui.pin}…</p>}
      {ui.s === 'done' && ui.r.status === 'found' && (
        <p className={`${box} bg-emerald-50 text-emerald-900`}><Check size={16} aria-hidden className="mt-0.5 shrink-0 text-emerald-600" />
          <span className="min-w-0"><strong>{ui.r.city ? `${ui.r.city}, ` : ''}{ui.r.stateName}</strong><span className="block text-xs text-emerald-800">{ui.r.state ? 'City and state filled in. You can change them.' : 'Please choose your state below.'}</span>{ui.r.areas.length > 0 && <span className="block truncate text-xs text-emerald-800/80">{ui.r.areas.slice(0, 3).join(', ')}</span>}</span></p>
      )}
      {ui.s === 'done' && ui.r.status === 'not_found' && <p className={`${box} bg-amber-50 text-amber-900`}><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-amber-600" /><span>We could not find pincode {ui.pin}. Check the digits, or type your city and choose your state yourself.</span></p>}
      {ui.s === 'done' && ui.r.status === 'unavailable' && <p className={`${box} bg-amber-50 text-amber-900`}><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-amber-600" /><span>We could not check pincode {ui.pin} right now. Please type your city and choose your state yourself.</span></p>}
    </div>
  );
}

export default function Checkout() {
  const cart = useCart();
  // "Buy now" passes just the one item in router state, so the cart itself is left alone.
  const buyNow = (useLocation().state as { buyNow?: CartLine } | null)?.buyNow ?? null;
  const direct = useMemo(() => (buyNow ? priceCart([buyNow]) : null), [buyNow]);
  const lines = useMemo(() => (buyNow ? [buyNow] : cart.lines), [buyNow, cart.lines]);
  const priced = direct ? direct.priced : cart.priced;
  const subtotal = direct ? direct.subtotal : cart.subtotal;
  const savings = direct ? direct.savings : cart.savings;
  const clear = () => { if (!buyNow) cart.clear(); };
  const { user, profile } = useAuth();
  const nav = useNavigate();
  const [cfg, setCfg] = useState<ShippingConfig>(DEFAULT_SHIPPING);
  const [f, setF] = useState({ name: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [code, setCode] = useState('');
  const [coupon, setCoupon] = useState<{ code: string; amount: number } | null>(null);
  const [cMsg, setCMsg] = useState('');

  useEffect(() => { fetchSetting<ShippingConfig>('shipping').then((v) => v && setCfg({ ...DEFAULT_SHIPPING, ...v })).catch(() => undefined); }, []);
  useEffect(() => { if (profile) setF((x) => ({ ...x, name: x.name || profile.full_name || '', phone: x.phone || profile.phone || '' })); }, [profile]);

  const shipping = useMemo(() => computeShipping(f.state, lines.map((l) => ({ quantity: l.quantity, weightGrams: l.weightGrams })), cfg), [f.state, lines, cfg]);
  const items = useMemo(() => lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })), [lines]);
  const applyCoupon = async () => {
    setCMsg('');
    if (!code.trim()) return;
    try {
      const r = await callFunction<{ valid: boolean; couponAmount: number; couponCode: string | null }>('validate-coupon', { items, state: f.state, couponCode: code.trim() });
      if (r.couponCode && r.couponAmount > 0) { setCoupon({ code: r.couponCode, amount: r.couponAmount }); setCMsg(`Coupon ${r.couponCode} applied.`); }
      else { setCoupon(null); setCMsg('This coupon gives no discount on your cart.'); }
    } catch (ex) { setCoupon(null); setCMsg((ex as Error).message); }
  };
  const discount = coupon?.amount ?? 0;
  const total = Math.max(0, subtotal - discount) + (f.state ? shipping : 0);   // shipping depends on the state, so it is added only once the state is known
  useSeo({ title: 'Checkout', noindex: true });
  const began = useRef(false);
  useEffect(() => { if (lines.length && !began.current) { began.current = true; track('begin_checkout', { value: subtotal, items: priced.map((l) => ({ id: l.productId, name: l.name, price: l.unit, quantity: l.quantity })) }); } }, [lines.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // ---- pincode -> city and state ----
  // Rules (the logic itself is in lib/pincode.ts and is unit-tested): only the newest lookup may change the form; a box is filled when it is empty
  // or still holds what the last lookup put there; what the customer typed or chose is never overwritten; an earlier fill is taken back as soon as
  // the pincode changes, so a city or state from another pincode can never stay behind.
  const [pinUi, setPinUi] = useState<PinUi>({ s: 'idle' });
  const memo = useRef<FillMemo>({ city: '', state: '' });
  const seq = useRef(0);
  const latest = useRef(f); latest.current = f;
  const [flash, setFlash] = useState<{ city: boolean; state: boolean; n: number } | null>(null);
  const glow = (k: 'city' | 'state') => (flash && flash[k] ? (flash.n % 2 ? 'just-filled-a' : 'just-filled-b') : '');   // two identical animations, alternated, so each fill restarts the glow
  const fill = (r: PinResult | null) => {
    const cur = latest.current; const out = applyPinResult({ city: cur.city, state: cur.state }, memo.current, r);
    memo.current = out.memo;
    setF((x) => ({ ...x, city: out.next.city, state: out.next.state }));
    const hit = { city: !!out.next.city && out.next.city !== cur.city, state: !!out.next.state && out.next.state !== cur.state };
    if (hit.city || hit.state) setFlash((x) => ({ ...hit, n: (x?.n ?? 0) + 1 }));
  };
  const onPin = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.replace(/\D/g, '').slice(0, 6); const mine = ++seq.current;
    setF((x) => ({ ...x, pincode: v }));
    fill(null);   // whatever an earlier pincode filled in no longer applies
    if (v.length < 6) { setPinUi({ s: 'idle' }); return; }
    if (!isValidPincode(v)) { setPinUi({ s: 'done', pin: v, r: { status: 'not_found' } }); return; }
    setPinUi({ s: 'loading', pin: v });
    void resolvePincode(v).then((r) => { if (mine !== seq.current) return; setPinUi({ s: 'done', pin: v, r }); fill(r); });
  };
  const chooseState = (state: string) => { memo.current = { ...memo.current, state }; setF((x) => ({ ...x, state })); setFlash((x) => ({ city: false, state: true, n: (x?.n ?? 0) + 1 })); };
  // The pincode and the state must agree: shipping (and the invoice's tax split) depend on the state. Checked against India Post's answer when we have it, and against the Tamil Nadu pincode range always.
  const mismatch = useMemo(() => {
    if (f.pincode.length !== 6 || !f.state) return null;
    const r = pinUi.s === 'done' && pinUi.pin === f.pincode && pinUi.r.status === 'found' ? pinUi.r : null;
    if (r?.state && r.state !== f.state) return { text: `Pincode ${f.pincode} is in ${r.state}, but the state chosen is ${f.state}.`, fix: r.state };
    if (pincodeStateConflict(f.pincode, f.state)) return { text: `Pincode ${f.pincode} does not belong to ${f.state}. Please check the pincode and the state.`, fix: null };
    return null;
  }, [f.pincode, f.state, pinUi]);
  const blocked = !f.state || !!mismatch;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  if (lines.length === 0) return <div className="container-x py-20"><h1 className="h-display text-center text-4xl">Checkout</h1><div className="mt-8"><Empty title="Your cart is empty"><Link to="/shop" className="btn btn-primary mt-4">Browse products</Link></Empty></div></div>;

  const pay = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!f.state) { setErr('Please choose your state: the shipping charge depends on it.'); return; }
    if (mismatch) { setErr(mismatch.text); return; }
    setBusy(true);
    try {
      const ok = await loadRazorpay();
      if (!ok) throw new Error('Could not load the payment window. Check your connection and retry.');
      // Server recalculates prices, stock and shipping; the amounts shown here are only a preview.
      const o = await callFunction<CreateRes>('create-razorpay-order', { items, address: f, couponCode: coupon?.code });
      const rz = new window.Razorpay!({
        key: o.keyId || SITE.razorpayKey, amount: o.amountPaise, currency: 'INR', name: 'Aureson Apparels', description: `Order ${o.orderNumber}`,
        order_id: o.razorpayOrderId, prefill: { name: f.name, email: user?.email, contact: f.phone }, theme: { color: '#e5232d' },
        method: RAZORPAY_METHODS, retry: { enabled: true, max_count: 3 }, timeout: 900, remember_customer: true,
        modal: { confirm_close: true, ondismiss: () => { setBusy(false); setErr('Payment was not completed. You can try again.'); } },
        handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const v = await callFunction<{ status: string }>('verify-payment', { orderId: o.orderId, ...r });
            clear(); nav(`/order-success/${o.orderId}${v.status === 'pending' ? '?pending=1' : ''}`);
          } catch (ex) { setBusy(false); setErr((ex as Error).message); }
        },
      });
      rz.on('payment.failed', () => { setBusy(false); setErr('Payment failed. You have not been charged for a failed attempt — please try again.'); });
      rz.open();
    } catch (ex) { setBusy(false); setErr((ex as Error).message); }
  };

  return (
    <>
      <PageHero eyebrow="Checkout" title="Delivery & payment" />
      <form onSubmit={pay} className="container-x grid gap-8 pb-8 lg:grid-cols-[1fr_24rem]">
        <div className="glass grid gap-4 rounded-3xl p-6 sm:grid-cols-2 sm:p-8">
          <div className="sm:col-span-2"><label className="label" htmlFor="name">Full name</label><input id="name" required className="field" value={f.name} onChange={set('name')} autoComplete="name" /></div>
          <div><label className="label" htmlFor="phone">Phone / WhatsApp</label><input id="phone" required inputMode="tel" className="field" value={f.phone} onChange={set('phone')} autoComplete="tel" /></div>
          <div><label className="label" htmlFor="email">Email</label><input id="email" disabled className="field opacity-70" value={user?.email ?? ''} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="l1">Address line 1</label><input id="l1" required className="field" value={f.line1} onChange={set('line1')} autoComplete="address-line1" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="l2">Address line 2 (optional)</label><input id="l2" className="field" value={f.line2} onChange={set('line2')} autoComplete="address-line2" /></div>
          <div><label className="label" htmlFor="pin">Pincode</label><input id="pin" required pattern="\d{6}" inputMode="numeric" maxLength={6} className="field" value={f.pincode} onChange={onPin} autoComplete="postal-code" aria-describedby="pin-status" /></div>
          <PinStatus ui={pinUi} />
          <div><label className="label" htmlFor="city">City</label><input id="city" required className={`field ${glow('city')}`} value={f.city} onChange={set('city')} autoComplete="address-level2" /></div>
          <div><label className="label" htmlFor="state">State</label><Select id="state" className={glow('state')} value={f.state} placeholder="Select your state" onChange={set('state')}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</Select></div>
          {mismatch && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-800 sm:col-span-2">
              <TriangleAlert size={18} aria-hidden className="shrink-0 text-red-600" /><span className="min-w-0 flex-1">{mismatch.text} Shipping and tax are worked out from the state.</span>
              {mismatch.fix && <button type="button" onClick={() => chooseState(mismatch.fix!)} className="btn btn-dark btn-sm">Use {mismatch.fix}</button>}
            </div>
          )}
        </div>
        <aside className="glass h-fit rounded-3xl p-6 lg:sticky lg:top-28">
          <h2 className="font-display text-lg font-semibold">Summary</h2>
          {buyNow && <p className="mt-1 text-xs text-ink-500">Buy now: only this item is included. Your cart is unchanged.</p>}
          <ul className="mt-4 space-y-2 text-sm">{priced.map((l) => <li key={l.variantId} className="flex justify-between gap-3"><span className="text-ink-500">{l.name} ({l.color}/{l.size}) × {l.quantity}</span><span>{inr(l.lineTotal)}</span></li>)}</ul>
          <div className="mt-4 space-y-2 border-t border-ink/10 pt-4 text-sm">
            {savings > 0 && <div className="flex justify-between text-emerald-700"><span>Product savings</span><span>-{inr(savings)}</span></div>}
            <div className="flex justify-between"><span className="text-ink-500">Subtotal</span><span>{inr(subtotal)}</span></div>
            {discount > 0 && <div className="flex justify-between text-emerald-700"><span>Coupon {coupon?.code}</span><span>-{inr(discount)}</span></div>}
            <div className="flex justify-between"><span className="text-ink-500">Shipping{f.state ? ` (${f.state})` : ''}</span><span>{mismatch ? 'Fix state above' : f.state ? inr(shipping) : 'Enter your pincode'}</span></div>
            <div className="flex justify-between border-t border-ink/10 pt-3 font-display text-lg font-bold"><span>{f.state ? 'Total' : 'Total before shipping'}</span><span>{inr(total)}</span></div>
          </div>
          <div className="mt-4"><label className="label" htmlFor="coupon">Coupon code</label>
            <div className="flex gap-2"><input id="coupon" className="field uppercase" value={code} onChange={(e) => { setCode(e.target.value); setCoupon(null); }} placeholder="Enter code" /><button type="button" onClick={applyCoupon} className="btn btn-ghost btn-sm">Apply</button></div>
            <p role="status" className="mt-1 text-xs text-ink-500">{cMsg}</p></div>
          <div className="mt-4"><p className="label !mb-2">Pay securely with</p>
            <ul className="flex flex-wrap gap-2 text-xs font-semibold">{['UPI', 'Cards', 'Net banking', 'Wallets', 'EMI', 'Pay Later'].map((m) => <li key={m} className="rounded-full border border-ink/10 bg-cement-100 px-3 py-1.5">{m}</li>)}</ul></div>
          <p className="mt-3 text-xs text-ink-500">The final amount is confirmed securely on our server. EMI and Pay Later show only when your card or order is eligible. Cash on delivery is not available.</p>
          {err && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}
          {!f.state && <p className="mt-3 text-xs text-ink-500">Enter your pincode or choose your state to see the shipping charge and pay.</p>}
          <button disabled={busy || blocked} className="btn btn-primary mt-5 w-full">{busy ? 'Processing…' : blocked ? 'Complete your address' : `Pay ${inr(total)}`}</button>
        </aside>
      </form>
    </>
  );
}
