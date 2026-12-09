-- Aureson Apparels: database audit. READ-ONLY (it only reads the catalogue, it changes nothing).
-- Paste into Supabase > SQL Editor and click Run. An empty result means the database matches what the site expects.
-- Each row it returns is a difference. "EXTRA" objects usually come from an older setup of the same project.
-- Generated from migrations 001-010: 22 tables, 183 columns, 14 functions, 11 triggers, 46 policies.

with
exp_cols(tbl, col) as (values
    ('profiles','id'), ('profiles','email'), ('profiles','full_name'), ('profiles','phone'),
    ('profiles','role'), ('profiles','created_at'), ('profiles','updated_at'), ('categories','id'),
    ('categories','slug'), ('categories','name'), ('categories','sort_order'), ('categories','created_at'),
    ('categories','body_part'), ('categories','image_url'), ('categories','is_active'), ('products','id'),
    ('products','slug'), ('products','name'), ('products','description'), ('products','category_id'),
    ('products','fabric'), ('products','gsm'), ('products','sleeve'), ('products','price'),
    ('products','mrp'), ('products','weight_grams'), ('products','min_order_qty'), ('products','made_to_order'),
    ('products','image_urls'), ('products','is_active'), ('products','is_featured'), ('products','created_at'),
    ('products','updated_at'), ('products','long_description'), ('products','meta_title'), ('products','meta_description'),
    ('products','sold_count'), ('products','spin_images'), ('products','model_url'), ('product_variants','id'),
    ('product_variants','product_id'), ('product_variants','size'), ('product_variants','color'), ('product_variants','sku'),
    ('product_variants','price_override'), ('product_variants','stock'), ('product_variants','created_at'), ('inventory_movements','id'),
    ('inventory_movements','variant_id'), ('inventory_movements','delta'), ('inventory_movements','reason'), ('inventory_movements','order_id'),
    ('inventory_movements','created_at'), ('orders','id'), ('orders','order_number'), ('orders','user_id'),
    ('orders','status'), ('orders','subtotal'), ('orders','shipping'), ('orders','total'),
    ('orders','currency'), ('orders','shipping_address'), ('orders','contact_email'), ('orders','contact_phone'),
    ('orders','courier'), ('orders','tracking_number'), ('orders','admin_note'), ('orders','created_at'),
    ('orders','updated_at'), ('orders','discount_total'), ('orders','coupon_code'), ('orders','source'),
    ('orders','payment_method'), ('orders','invoice_number'), ('orders','stock_deducted'), ('order_items','id'),
    ('order_items','order_id'), ('order_items','variant_id'), ('order_items','product_name'), ('order_items','size'),
    ('order_items','color'), ('order_items','unit_price'), ('order_items','quantity'), ('order_items','image_url'),
    ('order_items','list_price'), ('payments','id'), ('payments','order_id'), ('payments','razorpay_order_id'),
    ('payments','razorpay_payment_id'), ('payments','amount_paise'), ('payments','currency'), ('payments','status'),
    ('payments','failure_reason'), ('payments','created_at'), ('payments','updated_at'), ('payments','refunded_paise'),
    ('webhook_events','event_id'), ('webhook_events','event_type'), ('webhook_events','processed'), ('webhook_events','received_at'),
    ('enquiries','id'), ('enquiries','type'), ('enquiries','status'), ('enquiries','name'),
    ('enquiries','phone'), ('enquiries','email'), ('enquiries','company'), ('enquiries','quantity'),
    ('enquiries','details'), ('enquiries','message'), ('enquiries','file_paths'), ('enquiries','user_id'),
    ('enquiries','admin_note'), ('enquiries','created_at'), ('reviews','id'), ('reviews','customer_name'),
    ('reviews','text'), ('reviews','rating'), ('reviews','photo_url'), ('reviews','video_url'),
    ('reviews','is_approved'), ('reviews','sort_order'), ('reviews','created_at'), ('reviews','product_id'),
    ('reviews','user_id'), ('reviews','title'), ('site_settings','key'), ('site_settings','value'),
    ('site_settings','updated_at'), ('site_content','key'), ('site_content','value'), ('site_content','updated_at'),
    ('banners','id'), ('banners','desktop_url'), ('banners','mobile_url'), ('banners','alt'),
    ('garment_info','id'), ('garment_info','category_id'), ('garment_info','headline'), ('garment_info','intro'), ('garment_info','images'),
    ('garment_info','price_from'), ('garment_info','specs'), ('garment_info','benefits'), ('garment_info','features'),
    ('garment_info','customisation'), ('garment_info','use_cases'), ('garment_info','is_active'),
    ('banners','sort_order'), ('banners','is_active'), ('banners','created_at'), ('site_videos','id'),
    ('site_videos','video_url'), ('site_videos','poster_url'), ('site_videos','title'), ('site_videos','sort_order'),
    ('site_videos','is_active'), ('site_videos','created_at'), ('coupons','id'), ('coupons','code'),
    ('coupons','kind'), ('coupons','value'), ('coupons','min_order'), ('coupons','max_uses'),
    ('coupons','used_count'), ('coupons','expires_at'), ('coupons','is_active'), ('coupons','created_at'),
    ('stock_reservations','id'), ('stock_reservations','order_id'), ('stock_reservations','variant_id'), ('stock_reservations','quantity'),
    ('stock_reservations','expires_at'), ('stock_reservations','created_at'), ('wishlists','user_id'), ('wishlists','product_id'),
    ('wishlists','created_at'), ('subscribers','id'), ('subscribers','email'), ('subscribers','source'),
    ('subscribers','is_subscribed'), ('subscribers','confirm_sent_at'), ('subscribers','created_at'), ('subscribers','unsubscribed_at'),
    ('newsletter_campaigns','id'), ('newsletter_campaigns','subject'), ('newsletter_campaigns','body'), ('newsletter_campaigns','sent_count'),
    ('newsletter_campaigns','created_at'), ('app_migrations','name'), ('app_migrations','applied_at'), ('payment_refunds','refund_id'),
    ('payment_refunds','payment_id'), ('payment_refunds','amount_paise'), ('payment_refunds','created_at')
),
exp_tables as (select distinct tbl from exp_cols),
exp_fn(fn, nargs) as (values
    ('set_updated_at',0), ('handle_new_user',0), ('is_admin',0), ('prevent_role_change',0),
    ('mark_payment_paid',3), ('mark_payment_failed',2), ('assign_invoice_number',0), ('restore_stock_on_cancel',0),
    ('reserve_stock',4), ('create_manual_order',1), ('deduct_stock_on_status',0), ('mark_payment_refunded',3),
    ('cleanup_stale_orders',1), ('cleanup_job_status',0)
),
exp_trg(trg, tbl) as (values
    ('profiles_updated','profiles'), ('on_auth_user_created','auth.users'), ('profiles_no_role_change','profiles'),
    ('products_updated','products'), ('orders_updated','orders'), ('payments_updated','payments'),
    ('settings_updated','site_settings'), ('site_content_updated','site_content'), ('orders_invoice','orders'),
    ('orders_restock','orders'), ('orders_deduct_stock','orders')
),
exp_pol(pol, tbl) as (values
    ('profiles_select_own_or_admin','profiles'), ('profiles_update_own','profiles'),
    ('profiles_admin_update','profiles'), ('categories_read','categories'),
    ('categories_admin_all','categories'), ('products_read_active','products'),
    ('products_admin_all','products'), ('variants_read','product_variants'),
    ('variants_admin_all','product_variants'), ('inv_mov_admin_read','inventory_movements'),
    ('inv_mov_admin_insert','inventory_movements'), ('orders_select_own_or_admin','orders'),
    ('orders_admin_update','orders'), ('order_items_select','order_items'),
    ('payments_select','payments'), ('enquiries_insert_public','enquiries'),
    ('enquiries_admin_select','enquiries'), ('enquiries_admin_update','enquiries'),
    ('enquiries_admin_delete','enquiries'), ('reviews_read_approved','reviews'),
    ('reviews_admin_all','reviews'), ('settings_read','site_settings'),
    ('settings_admin_all','site_settings'), ('product_images_admin_write','storage.objects'),
    ('review_media_admin_write','storage.objects'), ('enquiry_uploads_insert','storage.objects'),
    ('enquiry_uploads_admin_read','storage.objects'), ('enquiry_uploads_admin_delete','storage.objects'),
    ('content_read','site_content'), ('content_admin_all','site_content'),
    ('banners_read','banners'), ('banners_admin_all','banners'),
    ('videos_read','site_videos'), ('videos_admin_all','site_videos'),
    ('garment_info_read','garment_info'), ('garment_info_admin_all','garment_info'),
    ('coupons_admin_all','coupons'), ('reviews_insert_own','reviews'),
    ('site_media_admin_write','storage.objects'), ('wishlist_own_select','wishlists'),
    ('wishlist_own_insert','wishlists'), ('wishlist_own_delete','wishlists'),
    ('subscribers_admin_all','subscribers'), ('campaigns_admin_all','newsletter_campaigns'),
    ('product-media public read','storage.objects'), ('product-media admin write','storage.objects'),
    ('app_migrations_admin_read','app_migrations'), ('payment_refunds_admin_read','payment_refunds')
),
exp_rls(tbl) as (values
    ('profiles'), ('categories'), ('products'), ('product_variants'), ('inventory_movements'), ('orders'),
    ('order_items'), ('payments'), ('webhook_events'), ('enquiries'), ('reviews'), ('site_settings'),
    ('site_content'), ('banners'), ('site_videos'), ('garment_info'), ('coupons'), ('stock_reservations'), ('wishlists'),
    ('subscribers'), ('newsletter_campaigns'), ('app_migrations'), ('payment_refunds')
),
exp_enum(typ, val) as (values
    ('user_role','customer'), ('user_role','admin'), ('order_status','pending_payment'), ('order_status','paid'),
    ('order_status','processing'), ('order_status','shipped'), ('order_status','delivered'), ('order_status','cancelled'),
    ('order_status','refunded'), ('payment_status','created'), ('payment_status','paid'), ('payment_status','failed'),
    ('payment_status','refunded'), ('enquiry_type','custom'), ('enquiry_type','bulk'), ('enquiry_type','contact'),
    ('enquiry_status','new'), ('enquiry_status','contacted'), ('enquiry_status','quoted'), ('enquiry_status','won'),
    ('enquiry_status','lost'), ('order_status','expired')
),
exp_bucket(id) as (values ('product-images'), ('review-media'), ('enquiry-uploads'), ('site-media'), ('product-media')),

act_cols as (
  select c.table_name::text as tbl, c.column_name::text as col, c.is_nullable, c.column_default, c.is_identity, c.is_generated
    from information_schema.columns c join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
   where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
),
act_fn as (
  select p.proname::text as fn, p.pronargs::int as nargs, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f'
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
),
act_trg as (
  select t.tgname::text as trg, c.relname::text as tbl
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
   where not t.tgisinternal and n.nspname in ('public', 'auth')
),
act_pol as (
  select policyname::text as pol, case when schemaname = 'public' then tablename::text else schemaname || '.' || tablename end as tbl
    from pg_policies where schemaname in ('public', 'storage')
)
select kind, object, problem from (
  select 'table' as kind, e.tbl as object, 'MISSING: table does not exist' as problem
    from exp_tables e where not exists (select 1 from information_schema.tables t where t.table_schema = 'public' and t.table_name = e.tbl)
  union all
  select 'column', e.tbl || '.' || e.col, 'MISSING: column does not exist'
    from exp_cols e where exists (select 1 from act_cols a where a.tbl = e.tbl) and not exists (select 1 from act_cols a where a.tbl = e.tbl and a.col = e.col)
  union all
  select 'column', a.tbl || '.' || a.col, 'EXTRA and REQUIRED (not null, no default): the site cannot insert rows into this table'
    from act_cols a
   where a.tbl in (select tbl from exp_tables) and a.is_nullable = 'NO' and a.column_default is null and a.is_identity = 'NO' and a.is_generated = 'NEVER'
     and not exists (select 1 from exp_cols e where e.tbl = a.tbl and e.col = a.col)
  union all
  select 'function', e.fn || '(' || e.nargs || ' args)', 'MISSING: function does not exist'
    from exp_fn e where not exists (select 1 from act_fn f where f.fn = e.fn and f.nargs = e.nargs)
  union all
  select 'function', f.fn || '(' || f.args || ')', 'EXTRA: not part of this project (an old overload makes calls ambiguous)'
    from act_fn f where not exists (select 1 from exp_fn e where e.fn = f.fn and e.nargs = f.nargs)
  union all
  select 'trigger', e.trg || ' on ' || e.tbl, 'MISSING: trigger does not exist'
    from exp_trg e where not exists (select 1 from act_trg t where t.trg = e.trg)
  union all
  select 'trigger', t.trg || ' on ' || t.tbl, 'EXTRA: trigger is not defined by this project'
    from act_trg t where t.tbl in (select tbl from exp_tables) and not exists (select 1 from exp_trg e where e.trg = t.trg)
  union all
  select 'policy', e.pol || ' on ' || e.tbl, 'MISSING: policy does not exist'
    from exp_pol e where not exists (select 1 from act_pol a where a.pol = e.pol and a.tbl = e.tbl)
  union all
  select 'policy', a.pol || ' on ' || a.tbl, 'EXTRA: policy is not defined by this project (could open access)'
    from act_pol a where (a.tbl in (select tbl from exp_tables) or a.tbl = 'storage.objects') and not exists (select 1 from exp_pol e where e.pol = a.pol and e.tbl = a.tbl)
  union all
  select 'security', e.tbl, 'Row-level security is OFF: anyone with the public key could read or change this table'
    from exp_rls e join pg_class c on c.relname = e.tbl join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
   where not c.relrowsecurity
  union all
  select 'enum', e.typ || ': ' || e.val, 'MISSING: value not in this enum type'
    from exp_enum e where not exists (select 1 from pg_enum v join pg_type t on t.oid = v.enumtypid where t.typname = e.typ and v.enumlabel = e.val)
  union all
  select 'storage', e.id, 'MISSING: storage bucket does not exist'
    from exp_bucket e where not exists (select 1 from storage.buckets b where b.id = e.id)
) found
order by kind, object;
