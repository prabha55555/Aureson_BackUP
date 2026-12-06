-- 012: second repair for a database that already held functions from an older setup. Run after 011. Safe to re-run.
--   The database had mark_payment_failed(p_rzp_order_id, p_reason, p_method) from the older setup. The server calls it with two
--   arguments (p_rzp_order_id, p_reason), exactly as 001 defines it, so a "payment.failed" notice from Razorpay could not be
--   recorded (no matching function, or two matching overloads once the 2-argument one exists).
--   The old 3-argument version is removed (nothing in the application passes p_method) and the 2-argument one is created as in 001.

drop function if exists public.mark_payment_failed(text, text, text);

create or replace function public.mark_payment_failed(p_rzp_order_id text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.payments set status='failed', failure_reason=left(coalesce(p_reason,''),300)
   where razorpay_order_id = p_rzp_order_id and status = 'created';
end $$;
revoke all on function public.mark_payment_failed(text,text) from public, anon, authenticated;
grant execute on function public.mark_payment_failed(text,text) to service_role;

insert into public.app_migrations(name) values ('012_mark_payment_failed_fix') on conflict (name) do nothing;
notify pgrst, 'reload schema';
