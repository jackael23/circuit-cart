-- Circuit Cart: initial schema
-- Tables, row level security (RLS), and the two order functions used by checkout.
-- Money is stored as integer centavos (PHP). ₱1,299.00 = 129900.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('customer', 'admin');
create type public.order_status as enum ('pending', 'paid', 'shipped', 'delivered', 'cancelled');

-- ---------------------------------------------------------------------------
-- Profiles (one row per auth user)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text check (char_length(full_name) <= 120),
  role        public.user_role not null default 'customer',
  created_at  timestamptz not null default now()
);

-- Create a profile automatically when someone signs up.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(new.raw_user_meta_data ->> 'full_name', 120));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- True when the signed-in user is an admin. Used by RLS policies.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
create table public.categories (
  id          bigint generated always as identity primary key,
  name        text not null,
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  sort_order  int not null default 0
);

create table public.products (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name              text not null check (char_length(name) between 2 and 140),
  brand             text not null,
  description       text not null default '',
  specs             jsonb not null default '{}'::jsonb,
  price_cents       int not null check (price_cents >= 0),
  compare_at_cents  int check (compare_at_cents is null or compare_at_cents > price_cents),
  stock             int not null default 0 check (stock >= 0),
  category_id       bigint not null references public.categories (id),
  images            text[] not null default '{}',
  is_active         boolean not null default true,
  is_featured       boolean not null default false,
  search            tsvector generated always as (
                      setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
                      setweight(to_tsvector('simple', coalesce(brand, '')), 'B') ||
                      setweight(to_tsvector('simple', coalesce(description, '')), 'C')
                    ) stored,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index products_category_idx on public.products (category_id) where is_active;
create index products_price_idx on public.products (price_cents) where is_active;
create index products_brand_idx on public.products (brand) where is_active;
create index products_search_idx on public.products using gin (search);

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger products_touch_updated_at
  before update on public.products
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Cart (signed-in users; guests keep their cart in localStorage)
-- ---------------------------------------------------------------------------
create table public.cart_items (
  user_id     uuid not null references auth.users (id) on delete cascade,
  product_id  uuid not null references public.products (id) on delete cascade,
  qty         int not null check (qty between 1 and 99),
  added_at    timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create table public.orders (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users (id) on delete restrict,
  status                 public.order_status not null default 'pending',
  subtotal_cents         int not null check (subtotal_cents >= 0),
  shipping_cents         int not null default 0 check (shipping_cents >= 0),
  total_cents            int not null check (total_cents = subtotal_cents + shipping_cents),
  currency               text not null default 'php',
  stripe_session_id      text unique,
  stripe_payment_intent  text,
  shipping_address       jsonb,
  stock_issue            boolean not null default false,  -- paid but stock ran out: admin must check
  created_at             timestamptz not null default now(),
  paid_at                timestamptz,
  updated_at             timestamptz not null default now()
);

create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);

create trigger orders_touch_updated_at
  before update on public.orders
  for each row execute function public.touch_updated_at();

create table public.order_items (
  id                bigint generated always as identity primary key,
  order_id          uuid not null references public.orders (id) on delete cascade,
  product_id        uuid references public.products (id) on delete set null,
  product_name      text not null,   -- snapshot at time of order
  unit_price_cents  int not null check (unit_price_cents >= 0),  -- snapshot
  qty               int not null check (qty between 1 and 99)
);

create index order_items_order_idx on public.order_items (order_id);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles    enable row level security;
alter table public.categories  enable row level security;
alter table public.products    enable row level security;
alter table public.cart_items  enable row level security;
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;

-- profiles: see and rename yourself; admins see everyone. Nobody changes role from the app.
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

-- categories: public read, admin write
create policy "categories: public read" on public.categories
  for select to anon, authenticated using (true);
create policy "categories: admin write" on public.categories
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- products: public sees active ones; admin sees and edits all
create policy "products: public read active" on public.products
  for select to anon, authenticated using (is_active or public.is_admin());
create policy "products: admin insert" on public.products
  for insert to authenticated with check (public.is_admin());
create policy "products: admin update" on public.products
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "products: admin delete" on public.products
  for delete to authenticated using (public.is_admin());

-- cart: your own rows only
create policy "cart: own rows" on public.cart_items
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- orders: read your own; admin reads all and changes status. Orders are created
-- only by create_pending_order() on the server (service role).
create policy "orders: read own or admin" on public.orders
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "orders: admin update" on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke insert, delete on public.orders from anon, authenticated;
revoke update on public.orders from anon, authenticated;
grant update (status) on public.orders to authenticated;  -- RLS limits this to admins

create policy "order_items: read via own order or admin" on public.order_items
  for select to authenticated using (
    public.is_admin() or exists (
      select 1 from public.orders o
      where o.id = order_id and o.user_id = auth.uid()
    )
  );
revoke insert, update, delete on public.order_items from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Checkout functions (server only: service role)
-- ---------------------------------------------------------------------------

-- Step 1 of checkout. Prices and stock come from the database, never from the browser.
-- p_items: [{"product_id": "<uuid>", "qty": 2}, ...]
create function public.create_pending_order(
  p_user_id uuid,
  p_items jsonb,
  p_shipping_cents int default 0,
  p_shipping_address jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_subtotal int := 0;
  v_line record;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'cart is empty' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'too many items' using errcode = '22023';
  end if;
  if p_shipping_cents < 0 then
    raise exception 'invalid shipping' using errcode = '22023';
  end if;

  -- merge duplicate lines, then check every product
  for v_line in
    select i.product_id, sum(i.qty)::int as qty, p.name, p.price_cents, p.stock, p.is_active
    from jsonb_to_recordset(p_items) as i(product_id uuid, qty int)
    left join public.products p on p.id = i.product_id
    group by i.product_id, p.name, p.price_cents, p.stock, p.is_active
  loop
    if v_line.name is null or not v_line.is_active then
      raise exception 'product % is not available', v_line.product_id using errcode = 'P0001';
    end if;
    if v_line.qty is null or v_line.qty < 1 or v_line.qty > 99 then
      raise exception 'invalid quantity for %', v_line.name using errcode = '22023';
    end if;
    if v_line.qty > v_line.stock then
      raise exception 'not enough stock for %', v_line.name using errcode = 'P0002';
    end if;
    v_subtotal := v_subtotal + v_line.price_cents * v_line.qty;
  end loop;

  insert into public.orders (user_id, subtotal_cents, shipping_cents, total_cents, shipping_address)
  values (p_user_id, v_subtotal, p_shipping_cents, v_subtotal + p_shipping_cents, p_shipping_address)
  returning id into v_order_id;

  insert into public.order_items (order_id, product_id, product_name, unit_price_cents, qty)
  select v_order_id, i.product_id, p.name, p.price_cents, sum(i.qty)::int
  from jsonb_to_recordset(p_items) as i(product_id uuid, qty int)
  join public.products p on p.id = i.product_id
  group by i.product_id, p.name, p.price_cents;

  return v_order_id;
end;
$$;

-- Step 2, called by the Stripe webhook after payment succeeds.
-- Safe to call twice (Stripe retries): only a pending order changes.
-- Returns true when the order was marked paid by this call.
create function public.mark_order_paid(
  p_order_id uuid,
  p_session_id text,
  p_payment_intent text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line record;
  v_short boolean := false;
begin
  perform 1 from public.orders
  where id = p_order_id and status = 'pending'
  for update;
  if not found then
    return false;
  end if;

  for v_line in
    select product_id, qty from public.order_items
    where order_id = p_order_id and product_id is not null
    order by product_id  -- fixed order avoids deadlocks between two webhooks
  loop
    update public.products
    set stock = stock - v_line.qty
    where id = v_line.product_id and stock >= v_line.qty;
    if not found then
      v_short := true;  -- someone else bought the last one; flag for the admin
    end if;
  end loop;

  update public.orders
  set status = 'paid',
      paid_at = now(),
      stripe_session_id = p_session_id,
      stripe_payment_intent = p_payment_intent,
      stock_issue = v_short
  where id = p_order_id;

  return true;
end;
$$;

revoke execute on function public.create_pending_order(uuid, jsonb, int, jsonb) from public, anon, authenticated;
revoke execute on function public.mark_order_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.create_pending_order(uuid, jsonb, int, jsonb) to service_role;
grant execute on function public.mark_order_paid(uuid, text, text) to service_role;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin dashboard
-- ---------------------------------------------------------------------------
-- Paid sales per day for the last p_days days (Manila time). Runs with the caller's
-- rights, so RLS means non-admins only ever see their own orders.
create function public.sales_by_day(p_days int default 7)
returns table (day date, orders bigint, revenue_cents bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select d::date as day,
         count(o.id) as orders,
         coalesce(sum(o.total_cents), 0)::bigint as revenue_cents
  from generate_series(
         (now() at time zone 'Asia/Manila')::date - (least(greatest(p_days, 1), 90) - 1),
         (now() at time zone 'Asia/Manila')::date,
         interval '1 day') as d
  left join public.orders o
    on (o.paid_at at time zone 'Asia/Manila')::date = d::date
   and o.status in ('paid', 'shipped', 'delivered')
  group by d
  order by d;
$$;

revoke execute on function public.sales_by_day(int) from public, anon;
grant execute on function public.sales_by_day(int) to authenticated;
