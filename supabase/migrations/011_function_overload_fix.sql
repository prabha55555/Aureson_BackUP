-- 011: repairs a database that already held functions from an older setup. Run after 010. Safe to re-run.
--   1. A leftover 4-argument mark_payment_paid(..., p_method text) sat next to the real 3-argument one. Every call with three
--      arguments matched both, PostgREST answered PGRST203 ("could not choose the best candidate function") and no payment
--      could be confirmed: orders stayed "Payment pending" although Razorpay had captured the money.
--   2. reserve_stock was not found under the name and arguments the server calls it with, so stock holds were skipped.
--      It is dropped (exact signature only) and created again as in 007.
-- Nothing in the application calls the 4-argument version, so removing it changes no behaviour.

-- ---------- 1. one mark_payment_paid only ----------
drop function if exists public.mark_payment_paid(text, text, bigint, text);

-- ---------- 2. reserve_stock, exactly as in 007 ----------
drop function if exists public.reserve_stock(uuid, uuid, jsonb, int);
create or replace function public.reserve_stock(p_order uuid, p_user uuid, p_items jsonb, p_minutes int default 30)
returns void language plpgsql security definer set search_path = public as $$
declare r record; avail int; mto boolean;
begin
  delete from public.stock_reservations where expires_at < now() - interval '1 day';
  -- a customer retrying payment does not compete with their own earlier attempt
  if p_user is not null then
    delete from public.stock_reservations sr using public.orders o
     where sr.order_id = o.id and o.user_id = p_user and o.status = 'pending_payment' and sr.order_id <> p_order;
  end if;
  for r in select (e->>'variant_id')::uuid as vid, sum((e->>'quantity')::int)::int as q
             from jsonb_array_elements(p_items) e group by 1 order by 1 loop
    select v.stock, p.made_to_order into avail, mto
      from public.product_variants v join public.products p on p.id = v.product_id
     where v.id = r.vid for update of v;
    if not found then raise exception 'variant_missing'; end if;
    if not mto then
      select avail - coalesce(sum(sr.quantity), 0) into avail
        from public.stock_reservations sr join public.orders o on o.id = sr.order_id
       where sr.variant_id = r.vid and sr.expires_at > now() and o.status = 'pending_payment' and sr.order_id <> p_order;
      if avail < r.q then raise exception 'out_of_stock:%', greatest(avail, 0); end if;
      insert into public.stock_reservations(order_id, variant_id, quantity, expires_at)
        values (p_order, r.vid, r.q, now() + make_interval(mins => p_minutes));
    end if;
  end loop;
end $$;
revoke all on function public.reserve_stock(uuid,uuid,jsonb,int) from public, anon, authenticated;
grant execute on function public.reserve_stock(uuid,uuid,jsonb,int) to service_role;

-- ---------- record it and refresh the API's view of the schema ----------
insert into public.app_migrations(name) values ('011_function_overload_fix') on conflict (name) do nothing;
notify pgrst, 'reload schema';
