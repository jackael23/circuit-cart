-- Circuit Cart M5: admin rules that must hold even if someone calls the REST API directly.
--   1. Order status can only move along the allowed path (same list as nextStatuses() in queries.ts).
--   2. Only the payment webhook (mark_order_paid) can mark an order paid, because it lowers the stock.
--   3. Cancelling a PAID order puts its stock back (unless stock_issue: the admin checks that by hand).
--   4. admin_order_counts(): order count per status for the dashboard (RLS applies).

-- ---------------------------------------------------------------------------
-- Order status guard
-- ---------------------------------------------------------------------------
--   pending  -> paid (webhook only) | cancelled
--   paid     -> shipped | cancelled
--   shipped  -> delivered
--   delivered, cancelled: final
create function public.orders_status_guard()
returns trigger
language plpgsql
security invoker            -- current_user = the real caller (authenticated / service_role / owner)
set search_path = ''
as $$
begin
  if new.status = old.status then
    return new;
  end if;

  if not (
       (old.status = 'pending' and new.status in ('paid', 'cancelled'))
    or (old.status = 'paid'    and new.status in ('shipped', 'cancelled'))
    or (old.status = 'shipped' and new.status = 'delivered')
  ) then
    raise exception 'cannot change order from % to %', old.status, new.status using errcode = 'P0003';
  end if;

  -- Signed-in users (even admins) cannot mark an order paid: that would skip the stock update.
  if new.status = 'paid' and current_user in ('anon', 'authenticated') then
    raise exception 'only the payment webhook can mark an order paid' using errcode = 'P0003';
  end if;

  return new;
end;
$$;

revoke execute on function public.orders_status_guard() from public, anon, authenticated;

create trigger orders_status_guard
  before update of status on public.orders
  for each row execute function public.orders_status_guard();

-- Paid order cancelled: return the items to stock (the admin refunds it in the Stripe dashboard).
-- Skipped when stock_issue is set: some items were never taken from stock, so the admin fixes
-- those numbers by hand. Runs as the owner so it works the same for admins and the server.
-- A trigger function cannot be called through the API.
create function public.orders_restock_on_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.products p
  set stock = p.stock + i.qty
  from (
    select product_id, sum(qty)::int as qty
    from public.order_items
    where order_id = new.id and product_id is not null
    group by product_id
  ) i
  where p.id = i.product_id;
  return null;
end;
$$;

revoke execute on function public.orders_restock_on_cancel() from public, anon, authenticated;

create trigger orders_restock_on_cancel
  after update of status on public.orders
  for each row
  when (old.status = 'paid' and new.status = 'cancelled' and not old.stock_issue)
  execute function public.orders_restock_on_cancel();

-- ---------------------------------------------------------------------------
-- Dashboard
-- ---------------------------------------------------------------------------
-- Orders per status, plus paid orders flagged with a stock issue. Runs with the
-- caller's rights: an admin sees every order, anyone else only their own.
create function public.admin_order_counts()
returns table (status public.order_status, orders bigint, stock_issues bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.status,
         count(*) as orders,
         count(*) filter (where o.stock_issue) as stock_issues
  from public.orders o
  group by o.status
  order by o.status;
$$;

revoke execute on function public.admin_order_counts() from public, anon;
grant execute on function public.admin_order_counts() to authenticated;

-- ---------------------------------------------------------------------------
-- Product images: admins may also READ the objects table.
-- Supabase Storage needs select + delete for remove(), so without this an admin could
-- upload images but not delete them. Shoppers still load images through the public URL.
-- ---------------------------------------------------------------------------
create policy "product-images: admin select" on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
