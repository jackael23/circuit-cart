-- Circuit Cart M3: cart for signed-in users.
--   cart_add_item()     add to cart (adds to the qty already there)
--   cart_set_qty()      change the qty of one line (0 = remove)
--   cart_merge_guest()  after login: move the guest cart (localStorage) into the account
--   After payment, the bought items leave the cart (trigger on orders).
--
-- All three functions run with the CALLER's rights (security invoker), so RLS still applies:
-- a user only ever touches their own cart_items rows, and only sees active products.
-- Quantities are capped to the stock and to 99. Max 50 different products per cart
-- (same limit as checkout). Checkout checks stock again, so the cart is only a "wish".
--
-- Error codes (mapped to friendly messages in src/lib/cart/repo.ts):
--   42501 not logged in · 22023 bad input · P0001 product not available
--   P0002 out of stock  · P0004 cart is full · P0005 line is not in the cart

create function public.cart_add_item(p_product_id uuid, p_qty int default 1)
returns int  -- qty now in the cart for this product
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_stock int;
  v_active boolean;
  v_qty int;
begin
  if v_uid is null then
    raise exception 'login required' using errcode = '42501';
  end if;
  if p_product_id is null or p_qty is null or p_qty < 1 or p_qty > 99 then
    raise exception 'invalid quantity' using errcode = '22023';
  end if;

  select stock, is_active into v_stock, v_active from public.products where id = p_product_id;
  if not found or not v_active then
    raise exception 'product is not available' using errcode = 'P0001';
  end if;
  if v_stock < 1 then
    raise exception 'out of stock' using errcode = 'P0002';
  end if;

  if not exists (select 1 from public.cart_items where user_id = v_uid and product_id = p_product_id)
     and (select count(*) from public.cart_items where user_id = v_uid) >= 50 then
    raise exception 'cart is full' using errcode = 'P0004';
  end if;

  insert into public.cart_items (user_id, product_id, qty)
  values (v_uid, p_product_id, least(p_qty, v_stock, 99))
  on conflict (user_id, product_id)
    do update set qty = least(public.cart_items.qty + p_qty, v_stock, 99)
  returning qty into v_qty;

  return v_qty;
end;
$$;

create function public.cart_set_qty(p_product_id uuid, p_qty int)
returns int  -- qty saved (may be lower than asked when stock is low); 0 = removed
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_stock int;
  v_active boolean;
  v_qty int;
begin
  if v_uid is null then
    raise exception 'login required' using errcode = '42501';
  end if;
  if p_product_id is null or p_qty is null or p_qty < 0 or p_qty > 99 then
    raise exception 'invalid quantity' using errcode = '22023';
  end if;

  if p_qty = 0 then
    delete from public.cart_items where user_id = v_uid and product_id = p_product_id;
    return 0;
  end if;

  select stock, is_active into v_stock, v_active from public.products where id = p_product_id;
  if not found or not v_active then
    raise exception 'product is not available' using errcode = 'P0001';
  end if;
  if v_stock < 1 then
    raise exception 'out of stock' using errcode = 'P0002';
  end if;

  update public.cart_items
  set qty = least(p_qty, v_stock, 99)
  where user_id = v_uid and product_id = p_product_id
  returning qty into v_qty;
  if not found then
    raise exception 'item is not in the cart' using errcode = 'P0005';
  end if;

  return v_qty;
end;
$$;

-- Guest cart → account, right after login.
-- p_items: [{"product_id": "<uuid>", "qty": 2}, ...]  (max 50 lines; duplicates are added up)
-- Rule: when the product is already in the account cart, keep the LARGER qty (not the sum).
--   Safe to call twice (a retry or a double click does not double the cart).
-- Returns one row per guest product with what happened:
--   added | merged | capped (lowered to stock) | unavailable | out_of_stock | cart_full
create function public.cart_merge_guest(p_items jsonb)
returns table (product_id uuid, qty int, result text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_line record;
  v_existing int;
  v_lines int;
  v_want int;
  v_new int;
begin
  if v_uid is null then
    raise exception 'login required' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'items must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'too many items' using errcode = '22023';
  end if;

  select count(*) into v_lines from public.cart_items c where c.user_id = v_uid;

  for v_line in
    select i.product_id as pid, sum(i.qty)::int as gqty, p.stock, p.is_active
    from jsonb_to_recordset(p_items) as i(product_id uuid, qty int)
    left join public.products p on p.id = i.product_id
    where i.product_id is not null and i.qty between 1 and 99
    group by i.product_id, p.stock, p.is_active
    order by i.product_id  -- fixed order: no deadlocks with another tab
  loop
    product_id := v_line.pid;

    if v_line.is_active is not true then
      qty := 0; result := 'unavailable';
      return next; continue;
    end if;
    if v_line.stock < 1 then
      qty := 0; result := 'out_of_stock';
      return next; continue;
    end if;

    select c.qty into v_existing from public.cart_items c
    where c.user_id = v_uid and c.product_id = v_line.pid
    for update;

    if not found then
      if v_lines >= 50 then
        qty := 0; result := 'cart_full';
        return next; continue;
      end if;
      v_existing := 0;
    end if;

    v_want := greatest(v_existing, v_line.gqty);
    v_new := least(v_want, v_line.stock, 99);

    insert into public.cart_items as c (user_id, product_id, qty)
    values (v_uid, v_line.pid, v_new)
    on conflict on constraint cart_items_pkey do update set qty = excluded.qty;

    if v_existing = 0 then
      v_lines := v_lines + 1;
    end if;

    qty := v_new;
    result := case
      when v_new < v_want then 'capped'
      when v_existing = 0 then 'added'
      else 'merged'
    end;
    return next;
  end loop;
end;
$$;

revoke execute on function public.cart_add_item(uuid, int) from public, anon;
revoke execute on function public.cart_set_qty(uuid, int) from public, anon;
revoke execute on function public.cart_merge_guest(jsonb) from public, anon;
grant execute on function public.cart_add_item(uuid, int) to authenticated;
grant execute on function public.cart_set_qty(uuid, int) to authenticated;
grant execute on function public.cart_merge_guest(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- After payment: take the bought items out of the buyer's cart.
-- If the cart now has MORE of a product than was bought (added after checkout started),
-- only the bought qty is taken away.
-- ---------------------------------------------------------------------------
create function public.clear_cart_after_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status = 'paid' then
    delete from public.cart_items c
    using public.order_items i
    where i.order_id = new.id
      and c.user_id = new.user_id
      and c.product_id = i.product_id
      and c.qty <= i.qty;

    update public.cart_items c
    set qty = c.qty - i.qty
    from public.order_items i
    where i.order_id = new.id
      and c.user_id = new.user_id
      and c.product_id = i.product_id
      and c.qty > i.qty;
  end if;
  return new;
end;
$$;

revoke execute on function public.clear_cart_after_payment() from public, anon, authenticated;

create trigger orders_clear_cart_after_payment
  after update of status on public.orders
  for each row execute function public.clear_cart_after_payment();
