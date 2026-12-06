import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import type { Profile } from '../../lib/types';

const COLS = 'id,email,full_name,phone,role';

/**
 * Staff access. Only admins are listed here; customers are on the Customers page, read-only.
 * To add an admin you search for the person's exact email, check the account that is found, and confirm.
 * The database still enforces who may change a role (admins only), so this page is a convenience, not the lock.
 */
export default function AdminStaff() {
  const { user } = useAuth();
  const [admins, setAdmins] = useState<Profile[]>([]);
  const [email, setEmail] = useState('');
  const [found, setFound] = useState<Profile | null>(null);
  const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  const say = (text: string, isError = false) => { setMsg(text); setBad(isError); };

  const load = () => supabase.from('profiles').select(COLS).eq('role', 'admin').order('email').then(({ data }) => setAdmins((data ?? []) as Profile[]));
  useEffect(() => { load(); }, []);

  const find = async (e: React.FormEvent) => {
    e.preventDefault(); setFound(null); say('');
    const addr = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(addr)) return say('Enter the full email address the person signed up with.', true);
    const { data, error } = await supabase.from('profiles').select(COLS).eq('email', addr).maybeSingle();
    if (error) return say('Could not search: ' + error.message, true);
    if (!data) return say('No account has that email. Ask the person to sign up on the website first, then search again.', true);
    if ((data as Profile).role === 'admin') return say(`${addr} is already an admin.`);
    setFound(data as Profile);
  };

  const setRole = async (p: Profile, role: 'admin' | 'customer') => {
    if (!confirm(`${role === 'admin' ? 'Give admin access to' : 'Remove admin access from'} ${p.email}?`)) return;
    const { error } = await supabase.from('profiles').update({ role }).eq('id', p.id);
    if (error) return say('Could not change role: ' + error.message, true);
    say(role === 'admin' ? `${p.email} is now an admin.` : `${p.email} is no longer an admin.`);
    if (role === 'admin') { setFound(null); setEmail(''); }
    load();
  };

  return (
    <div>
      <h1 className="h-display text-3xl">Staff</h1>
      <p className="text-sm text-ink-500">Admins can edit everything: products, orders, refunds and settings. Give admin access only to people you trust. Customers are listed on the Customers page.</p>

      <section className="glass mt-5 rounded-3xl p-5" aria-labelledby="add-admin">
        <h2 id="add-admin" className="font-display text-lg font-semibold">Add an admin</h2>
        <p className="mt-1 text-sm text-ink-500">The person must already have an account. Type the exact email they signed up with.</p>
        <form onSubmit={find} className="mt-3 flex flex-wrap items-center gap-3">
          <input type="email" className="field max-w-sm" placeholder="name@example.com" value={email} onChange={(e) => { setEmail(e.target.value); setFound(null); }} aria-label="Email of the person to make admin" required />
          <button className="btn btn-dark btn-sm">Find account</button>
        </form>
        {found && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/10 bg-white/60 p-3">
            <div><p className="font-semibold">{found.full_name || '—'}</p><p className="text-sm text-ink-500">{found.email}</p></div>
            <button className="btn btn-primary btn-sm" onClick={() => setRole(found, 'admin')}>Give admin access</button>
          </div>
        )}
        <p role="status" className={`mt-3 text-sm ${bad ? 'text-red-700' : 'text-brand-600'}`}>{msg}</p>
      </section>

      <h2 className="mt-8 font-display text-lg font-semibold">Current admins ({admins.length})</h2>
      <div className="mt-3 space-y-2">
        {admins.map((p) => (
          <div key={p.id} className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3">
            <div><p className="font-semibold">{p.full_name || '—'}{p.id === user?.id && <span className="ml-2 text-xs font-medium text-ink-500">(you)</span>}</p><p className="text-sm text-ink-500">{p.email}</p></div>
            <div className="flex items-center gap-3"><span className="chip btn-primary !text-white">admin</span>
              {p.id !== user?.id && <button className="btn btn-ghost btn-sm" onClick={() => setRole(p, 'customer')}>Remove admin</button>}</div>
          </div>
        ))}
        {admins.length === 0 && <p className="glass rounded-2xl p-4 text-sm text-ink-500">Loading…</p>}
      </div>
    </div>
  );
}
