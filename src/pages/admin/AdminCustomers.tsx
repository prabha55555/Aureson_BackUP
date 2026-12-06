import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { dateFmt, inr, PAID_STATUSES } from '../../lib/format';

interface Customer { id: string; email: string | null; full_name: string | null; phone: string | null; created_at: string }
interface Totals { orders: number; spent: number }

/** Read-only list of everyone with a customer account. Nothing here changes roles: staff access is managed on the Staff page. */
export default function AdminCustomers() {
  const [rows, setRows] = useState<Customer[]>([]);
  const [totals, setTotals] = useState<Record<string, Totals>>({});
  const [q, setQ] = useState(''); const [loading, setLoading] = useState(true); const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      const [p, o] = await Promise.all([
        supabase.from('profiles').select('id,email,full_name,phone,created_at').eq('role', 'customer').order('created_at', { ascending: false }).limit(1000),
        supabase.from('orders').select('user_id,total,status').in('status', [...PAID_STATUSES]).limit(10000),
      ]);
      if (p.error) setErr('Could not load customers: ' + p.error.message);
      setRows((p.data ?? []) as Customer[]);
      const t: Record<string, Totals> = {};
      for (const r of (o.data ?? []) as { user_id: string | null; total: number | string }[]) {
        if (!r.user_id) continue;
        const x = t[r.user_id] ?? { orders: 0, spent: 0 };
        x.orders += 1; x.spent += Number(r.total); t[r.user_id] = x;
      }
      setTotals(t); setLoading(false);
    })();
  }, []);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? rows.filter((r) => `${r.email ?? ''} ${r.full_name ?? ''} ${r.phone ?? ''}`.toLowerCase().includes(s)) : rows;
  }, [rows, q]);

  return (
    <div>
      <h1 className="h-display text-3xl">Customers</h1>
      <p className="text-sm text-ink-500">Everyone who has created an account on the website. This list is for viewing only. To give someone admin access, use the Staff page.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input className="field max-w-sm" placeholder="Search by name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
        {!loading && <span role="status" className="text-sm text-ink-500">{list.length === rows.length ? `${rows.length} customers` : `${list.length} of ${rows.length} customers`}</span>}
      </div>
      {err && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}
      <div className="mt-5 space-y-2">
        {loading && <p className="text-sm text-ink-500">Loading…</p>}
        {!loading && !err && list.length === 0 && <p className="glass rounded-2xl p-4 text-sm text-ink-500">{rows.length === 0 ? 'No customers have signed up yet.' : 'No customer matches your search.'}</p>}
        {list.map((c) => {
          const t = totals[c.id];
          return (
            <div key={c.id} className="glass grid gap-3 rounded-2xl p-3 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center">
              <div className="min-w-0"><p className="truncate font-semibold">{c.full_name || '—'}</p><p className="truncate text-sm text-ink-500">{c.email}</p></div>
              <div className="text-sm text-ink-500"><p>{c.phone || 'No phone'}</p><p>Joined {dateFmt(c.created_at)}</p></div>
              <div className="text-sm sm:text-right"><p className="font-semibold">{t ? inr(t.spent) : inr(0)}</p><p className="text-ink-500">{t ? `${t.orders} paid order${t.orders === 1 ? '' : 's'}` : 'No paid orders'}</p></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
