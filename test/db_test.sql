-- Database tests: RLS and checkout functions. Run on a throwaway database
-- after supabase-stub.sql + migrations + seed.sql. Stops at the first failure.
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

-- users: alice (customer), bob (customer), ana (admin)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@test.local', '{"full_name":"Alice"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@test.local', '{}'),
  ('00000000-0000-0000-0000-0000000000ad', 'ana@test.local', '{"full_name":"Ana Admin"}');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000ad';

create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;
grant execute on function pg_temp.ok(boolean, text) to public;

select pg_temp.ok((select count(*) = 3 from public.profiles), 'signup trigger made 3 profiles');
select pg_temp.ok((select full_name = 'Alice' from public.profiles where id = '00000000-0000-0000-0000-00000000000a'), 'signup trigger copies full_name');

-- hide one product for the visibility tests
update public.products set is_active = false where slug = 'tala-ring';

------------------------------------------------------------------ anon
set role anon;
select pg_temp.ok((select count(*) = 39 from public.products), 'anon sees 39 active products (hidden one excluded)');
select pg_temp.ok((select count(*) = 6 from public.categories), 'anon sees categories');
select pg_temp.ok((select count(*) = 0 from public.orders), 'anon sees no orders');
select pg_temp.ok((select count(*) from public.products where search @@ websearch_to_tsquery('simple', 'earbuds')) >= 2, 'full-text search finds earbuds');
do $$ begin
  update public.products set price_cents = 1 where slug = 'alon-buds-lite';
  if found then raise exception 'FAIL: anon changed a price'; end if;
  raise notice 'ok - anon cannot change prices';
end $$;
do $$ begin
  perform public.create_pending_order('00000000-0000-0000-0000-00000000000a', '[]'::jsonb);
  raise exception 'FAIL: anon could call create_pending_order';
exception when insufficient_privilege then raise notice 'ok - anon cannot create orders';
end $$;
reset role;

------------------------------------------------------------------ alice (customer)
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok((select count(*) = 39 from public.products), 'customer does not see hidden product');
select pg_temp.ok((select count(*) = 1 from public.profiles), 'customer sees only own profile');
do $$ begin
  update public.profiles set role = 'admin' where id = auth.uid();
  raise exception 'FAIL: customer made self admin';
exception when insufficient_privilege then raise notice 'ok - customer cannot change own role';
end $$;
update public.profiles set full_name = 'Alice R.' where id = auth.uid();
select pg_temp.ok((select full_name = 'Alice R.' from public.profiles where id = auth.uid()), 'customer can rename self');

insert into public.cart_items (user_id, product_id, qty)
select auth.uid(), id, 2 from public.products where slug = 'alon-buds-lite';
select pg_temp.ok((select count(*) = 1 from public.cart_items), 'customer adds to own cart');
do $$ begin
  insert into public.cart_items (user_id, product_id, qty)
  select '00000000-0000-0000-0000-00000000000b', id, 1 from public.products limit 1;
  raise exception 'FAIL: customer wrote into another cart';
exception when insufficient_privilege then raise notice 'ok - customer cannot write another user''s cart';
end $$;
do $$ begin
  insert into public.orders (user_id, subtotal_cents, total_cents) values (auth.uid(), 0, 0);
  raise exception 'FAIL: customer inserted an order directly';
exception when insufficient_privilege then raise notice 'ok - customer cannot insert orders directly';
end $$;
do $$ begin
  update public.products set stock = 999 where slug = 'alon-buds-lite';
  if found then raise exception 'FAIL: customer changed stock'; end if;
  raise notice 'ok - customer cannot change stock';
end $$;
reset role;

------------------------------------------------------------------ checkout (service role)
set role service_role;
-- bad inputs
do $$ begin
  perform public.create_pending_order('00000000-0000-0000-0000-00000000000a', '[]'::jsonb);
  raise exception 'FAIL: empty cart accepted';
exception when invalid_parameter_value then raise notice 'ok - empty cart rejected';
end $$;
do $$ begin
  perform public.create_pending_order('00000000-0000-0000-0000-00000000000a',
    jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug='sinag-air-purifier-mini'), 'qty', 3)));
  raise exception 'FAIL: over-stock accepted';
exception when sqlstate 'P0002' then raise notice 'ok - more than stock rejected';
end $$;
do $$ begin
  perform public.create_pending_order('00000000-0000-0000-0000-00000000000a',
    jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug='tala-ring'), 'qty', 1)));
  raise exception 'FAIL: hidden product accepted';
exception when sqlstate 'P0001' then raise notice 'ok - hidden product rejected';
end $$;
do $$ begin
  perform public.create_pending_order('00000000-0000-0000-0000-00000000000a',
    jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug='alon-buds-lite'), 'qty', 0)));
  raise exception 'FAIL: qty 0 accepted';
exception when invalid_parameter_value then raise notice 'ok - qty 0 rejected';
end $$;

-- good order: 2x Buds Lite (999) + same line again 1x (merged) + 1x Air Purifier (3299), shipping 150
create temp table t_order as
select public.create_pending_order(
  '00000000-0000-0000-0000-00000000000a',
  jsonb_build_array(
    jsonb_build_object('product_id', (select id from public.products where slug='alon-buds-lite'), 'qty', 2, 'price_cents', 1),
    jsonb_build_object('product_id', (select id from public.products where slug='alon-buds-lite'), 'qty', 1),
    jsonb_build_object('product_id', (select id from public.products where slug='sinag-air-purifier-mini'), 'qty', 1)),
  15000) as id;
grant select on t_order to public;
select pg_temp.ok((select subtotal_cents = 3*99900 + 329900 and total_cents = 3*99900 + 329900 + 15000 and status = 'pending'
                   from public.orders where id = (select id from t_order)), 'order total uses DB prices (ignores price from browser)');
select pg_temp.ok((select count(*) = 2 from public.order_items where order_id = (select id from t_order)), 'duplicate lines merged into 2 items');
select pg_temp.ok((select stock = 120 from public.products where slug='alon-buds-lite'), 'stock not touched while pending');

select pg_temp.ok(public.mark_order_paid((select id from t_order), 'cs_test_1', 'pi_test_1'), 'mark_order_paid returns true first time');
select pg_temp.ok(not public.mark_order_paid((select id from t_order), 'cs_test_1', 'pi_test_1'), 'webhook retry is ignored (idempotent)');
select pg_temp.ok((select stock = 117 from public.products where slug='alon-buds-lite'), 'stock decreased once (120 -> 117)');
select pg_temp.ok((select stock = 1 from public.products where slug='sinag-air-purifier-mini'), 'purifier stock 2 -> 1');
select pg_temp.ok((select status = 'paid' and paid_at is not null and not stock_issue from public.orders where id = (select id from t_order)), 'order is paid, no stock issue');

-- race: two pending orders for the last purifier, both get paid
create temp table t_race as
select public.create_pending_order('00000000-0000-0000-0000-00000000000b',
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug='sinag-air-purifier-mini'), 'qty', 1))) as id
union all
select public.create_pending_order('00000000-0000-0000-0000-00000000000a',
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug='sinag-air-purifier-mini'), 'qty', 1)));
grant select on t_race to public;
select public.mark_order_paid(id, 'cs_race_' || row_number() over ()) from t_race;
select pg_temp.ok((select count(*) filter (where stock_issue) = 1 from public.orders where id in (select id from t_race)), 'oversold order is flagged stock_issue');
select pg_temp.ok((select stock = 0 from public.products where slug='sinag-air-purifier-mini'), 'stock never goes below 0');
reset role;

------------------------------------------------------------------ bob sees only his orders
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.ok((select count(*) = 1 from public.orders), 'bob sees only his 1 order');
select pg_temp.ok((select count(*) = 1 from public.order_items), 'bob sees only his order items');
do $$ begin
  update public.orders set status = 'delivered';
  if found then raise exception 'FAIL: customer changed order status'; end if;
  raise notice 'ok - customer cannot change order status';
end $$;
reset role;

------------------------------------------------------------------ admin
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000ad';
select pg_temp.ok((select count(*) = 40 from public.products), 'admin sees all 40 products incl. hidden');
select pg_temp.ok((select count(*) = 3 from public.orders), 'admin sees all orders');
update public.orders set status = 'shipped' where id = (select id from t_order);
select pg_temp.ok((select status = 'shipped' from public.orders where id = (select id from t_order)), 'admin can change order status');
do $$ begin
  update public.orders set total_cents = 1 where id = (select id from t_order);
  raise exception 'FAIL: admin changed order total';
exception when insufficient_privilege then raise notice 'ok - order totals are read-only even for admin';
end $$;
update public.products set price_cents = 89900 where slug = 'alon-buds-lite';
select pg_temp.ok((select price_cents = 89900 and updated_at > created_at from public.products where slug='alon-buds-lite'), 'admin edits price, updated_at bumps');
select pg_temp.ok((select unit_price_cents = 99900 from public.order_items where order_id = (select id from t_order) and product_name = 'Alon Buds Lite'), 'old order keeps its price snapshot');
select pg_temp.ok((select sum(orders) = 3 and count(*) = 7 from public.sales_by_day(7)), 'sales_by_day: 7 days, 3 paid orders');
insert into storage.objects (bucket_id, name) values ('product-images', 'test.webp');
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok((select coalesce(sum(orders), 0) = 2 from public.sales_by_day(7)), 'customer sales_by_day only counts own orders (RLS)');
do $$ begin
  insert into storage.objects (bucket_id, name) values ('product-images', 'hack.webp');
  raise exception 'FAIL: customer uploaded an image';
exception when insufficient_privilege then raise notice 'ok - customer cannot upload product images';
end $$;
reset role;

\o
\echo ALL DB TESTS PASSED
