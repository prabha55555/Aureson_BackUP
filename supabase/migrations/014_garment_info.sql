-- 014: garment information pages. One row per category ("garment") holding what the Services page shows above the Bulk orders
-- section when a visitor picks that garment from "Shop by garment" on the home page: a headline, an introduction, pictures,
-- specifications, benefits, feature cards, customisation methods and use cases. Everything is edited in Admin > Garment pages.
-- A category with no row here still gets a page, built from its products (fabric, GSM, sizes, colours, price). Safe to re-run.

create table if not exists public.garment_info (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null unique references public.categories(id) on delete cascade,
  headline text,
  intro text,
  images text[] not null default '{}',
  price_from numeric(10,2) check (price_from is null or price_from >= 0),
  specs jsonb not null default '[]'::jsonb,        -- [{"label":"Fabric","value":"100% combed cotton"}]
  benefits jsonb not null default '[]'::jsonb,     -- [{"title":"Breathable","text":"..."}]
  features jsonb not null default '[]'::jsonb,     -- [{"title":"Premium fabric","text":"..."}]
  customisation text[] not null default '{}',      -- ["Screen printing","Embroidery"]
  use_cases text[] not null default '{}',          -- ["Corporate uniforms","School wear"]
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists garment_info_updated on public.garment_info;
create trigger garment_info_updated before update on public.garment_info
  for each row execute function public.set_updated_at();

alter table public.garment_info enable row level security;
drop policy if exists "garment_info_read" on public.garment_info;
create policy "garment_info_read" on public.garment_info for select using (is_active or public.is_admin());
drop policy if exists "garment_info_admin_all" on public.garment_info;
create policy "garment_info_admin_all" on public.garment_info for all using (public.is_admin()) with check (public.is_admin());

grant select on public.garment_info to anon, authenticated;
grant insert, update, delete on public.garment_info to authenticated;   -- the admin policy above gates these

insert into public.app_migrations(name) values ('014_garment_info') on conflict (name) do nothing;
notify pgrst, 'reload schema';
