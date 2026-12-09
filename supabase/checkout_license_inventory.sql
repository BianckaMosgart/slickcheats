-- Apply after checkout_server_only.sql. Existing account RLS compares user_id
-- with auth.uid(), so guest rows remain invisible to customer database roles.
begin;

alter table public.orders alter column user_id drop not null;
alter table public.user_products alter column user_id drop not null;

create or replace function public.core_settle_order(
  p_user_id uuid,
  p_order_id text,
  p_email text,
  p_payment_method text,
  p_currency text,
  p_subtotal_eur numeric,
  p_discount_eur numeric,
  p_total_eur numeric,
  p_items jsonb,
  p_ip_address text default '',
  p_coupon_code text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := p_user_id;
  v_balance numeric(12, 2);
  v_banned boolean := false;
  v_item jsonb;
  v_prod_id uuid;
  v_tier_id uuid;
  v_key_row record;
  v_qty int;
  v_delivered jsonb := '[]'::jsonb;
  v_coupon record;
begin
  if v_uid is null and lower(p_payment_method) = 'balance' then
    raise exception 'Not authenticated';
  end if;
  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'Order ID is required';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must include items';
  end if;
  if p_total_eur is null or p_total_eur < 0 then
    raise exception 'Invalid total';
  end if;

  -- Guests have no profile row to lock. Serialize all retries by order ID,
  -- and retain the profile lock to prevent concurrent balance overdrafts.
  perform pg_advisory_xact_lock(hashtextextended(p_order_id, 0));
  if v_uid is not null then
    insert into public.profiles (id, username, email, balance)
    select u.id, coalesce(nullif(u.raw_user_meta_data->>'username', ''), split_part(u.email, '@', 1)), coalesce(u.email, ''), 0
    from auth.users u where u.id = v_uid
    on conflict (id) do nothing;

    select balance, is_banned into strict v_balance, v_banned
    from public.profiles
    where id = v_uid
    for update;
  end if;

  if exists (select 1 from public.orders where id = p_order_id) then
    if not exists (
      select 1 from public.orders
      where id = p_order_id and user_id is not distinct from v_uid
        and email = coalesce(p_email, '') and lower(payment_method) = lower(p_payment_method)
        and total_eur = p_total_eur and status = 'delivered'
    ) then
      raise exception 'Conflicting order settlement';
    end if;
  else
    if v_banned then
      raise exception 'Account is banned';
    end if;

    if lower(p_payment_method) = 'balance' then
      if v_balance < p_total_eur then
        raise exception 'Insufficient balance';
      end if;
      update public.profiles
      set balance = round((balance - p_total_eur)::numeric, 2),
          updated_at = now()
      where id = v_uid
      returning balance into v_balance;
    end if;

    insert into public.orders (
      id, user_id, email, payment_method, payment_status, currency,
      subtotal_eur, discount_eur, total_eur, status, ip_address, coupon_code, fulfilled_at
    ) values (
      p_order_id, v_uid, coalesce(p_email, ''), p_payment_method, 'Paid', coalesce(p_currency, 'EUR'),
      round(p_subtotal_eur::numeric, 2), round(p_discount_eur::numeric, 2), round(p_total_eur::numeric, 2),
      'delivered', coalesce(p_ip_address, ''), upper(coalesce(p_coupon_code, '')), now()
    );

    -- Record coupon redemption if applicable
    if coalesce(trim(p_coupon_code), '') <> '' then
      select * into v_coupon from public.coupons where upper(code) = upper(trim(p_coupon_code)) and is_active = true for update;
      if found then
        update public.coupons set used_count = used_count + 1 where id = v_coupon.id;
        insert into public.coupon_redemptions (coupon_id, user_id, email, order_id)
        values (v_coupon.id, v_uid, coalesce(p_email, ''), p_order_id);
      end if;
    end if;

    -- Issue one real, eligible inventory key per unit. Raising on a shortage
    -- rolls back the order, any balance debit, coupon use, and every allocation.
    for v_item in select * from jsonb_array_elements(p_items)
    loop
      v_qty := (v_item->>'qty')::int;
      if v_qty is null or v_qty not between 1 and 20 then
        raise exception 'Invalid order quantity';
      end if;

      select id into v_prod_id
      from public.products
      where route = v_item->>'route'
      order by id
      limit 1;
      if not found then
        raise exception 'License inventory unavailable';
      end if;

      select id into v_tier_id
      from public.product_tiers
      where product_id = v_prod_id and lower(label) = lower(v_item->>'variantLabel')
      order by id
      limit 1;

      for v_key_row in
        select id, key_value
        from public.license_keys
        where product_id = v_prod_id
          and (tier_id is null or tier_id = v_tier_id)
          and status = 'Available'
        order by (tier_id is null), created_at, id
        limit v_qty
        for update skip locked
      loop
        update public.license_keys
        set status = 'Sold', order_id = p_order_id,
            buyer_email = coalesce(p_email, ''), sold_at = now()
        where id = v_key_row.id;

        insert into public.user_products (
          user_id, order_id, product_route, product_name, variant_label, quantity, license_key, status
        ) values (
          v_uid, p_order_id, v_item->>'route', coalesce(v_item->>'title', 'Product'),
          coalesce(v_item->>'variantLabel', 'Standard'), 1, v_key_row.key_value, 'active'
        );
        v_qty := v_qty - 1;
      end loop;

      if v_qty <> 0 then
        raise exception 'License inventory unavailable';
      end if;
    end loop;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'title', product_name, 'route', product_route, 'variantLabel', variant_label,
    'qty', quantity, 'key', license_key
  ) order by license_key), '[]'::jsonb) into v_delivered
  from public.user_products where order_id = p_order_id and user_id is not distinct from v_uid;

  return jsonb_build_object(
    'ok', true,
    'orderId', p_order_id,
    'balance', v_balance,
    'items', v_delivered
  );
end;
$$;

revoke execute on function public.core_settle_order(uuid, text, text, text, text, numeric, numeric, numeric, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.core_settle_order(uuid, text, text, text, text, numeric, numeric, numeric, jsonb, text, text) to service_role;

commit;
