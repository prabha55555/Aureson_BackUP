-- 013: third repair for a database that already held objects from an older setup. Run after 012. Safe to re-run.
-- Found by supabase/audit_schema.sql. The older setup had its own stock logic that competes with this project's:
--   1. Trigger orders_apply_stock (function orders_status_stock) also moved stock when an order's status changed. Next to this
--      project's orders_deduct_stock it can take stock twice on every paid order. It is removed.
--   2. This project's cancel / refund trigger (orders_restock, function restore_stock_on_cancel, as in 007) was missing, so a refund
--      or cancellation would not put stock back. It is created.
--   3. Two policies were missing: enquiries_insert_public (002) and "product-media public read" (008). They are created as written there.
--   4. Seven helper functions from the older setup are not used by this site. They are NOT dropped (nothing is lost), but they are
--      locked so that nobody with the public key can call them. Drop them later once you are sure they are not needed.

-- ---------- 1. one stock mechanism only ----------
drop trigger if exists orders_apply_stock on public.orders;

-- ---------- 2. cancel / refund puts stock back (as in 007) ----------
create or replace function public.restore_stock_on_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('cancelled','refunded') and old.status not in ('cancelled','refunded') and old.stock_deducted then
    update public.product_variants v set stock = v.stock + oi.quantity
      from public.order_items oi
      join public.product_variants pv on pv.id = oi.variant_id
      join public.products p on p.id = pv.product_id
     where oi.order_id = new.id and v.id = oi.variant_id and p.made_to_order = false;
    insert into public.inventory_movements(variant_id, delta, reason, order_id)
      select oi.variant_id, oi.quantity, 'order_cancelled', new.id from public.order_items oi
       where oi.order_id = new.id and oi.variant_id is not null;
    new.stock_deducted := false;
  end if;
  return new;
end $$;
drop trigger if exists orders_restock on public.orders;
create trigger orders_restock before update of status on public.orders
  for each row execute function public.restore_stock_on_cancel();

-- ---------- 3. the two missing policies ----------
drop policy if exists "enquiries_insert_public" on public.enquiries;
create policy "enquiries_insert_public" on public.enquiries for insert
  with check (status = 'new' and admin_note is null and (user_id is null or user_id = auth.uid()));

drop policy if exists "product-media public read" on storage.objects;
create policy "product-media public read" on storage.objects for select using (bucket_id = 'product-media');

-- ---------- 4. lock the unused helpers from the older setup (only the ones that exist) ----------
do $$
declare f text;
begin
  foreach f in array array[
    'public.apply_order_stock(uuid,boolean,text)',
    'public.create_online_order(jsonb)',
    'public.hit_rate_limit(text,integer,integer)',
    'public.orders_status_stock()',
    'public.purge_housekeeping()',
    'public.reserve_order_stock(uuid,integer)',
    'public.restore_order_stock(uuid)'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('revoke all on function %s from public, anon, authenticated', f);
    end if;
  end loop;
end $$;

insert into public.app_migrations(name) values ('013_align_with_older_setup') on conflict (name) do nothing;
notify pgrst, 'reload schema';
