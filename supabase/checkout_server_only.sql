-- Apply after schema.sql, admin_schema.sql and security_hardening.sql.
-- Requires a server with the updated service-role settlement client.
begin;

do $$
begin
  revoke execute on function public.core_topup_balance(numeric) from public, anon, authenticated;
exception when undefined_function then
  null;
end $$;
do $$
begin
  revoke execute on function public.core_complete_order(text, text, text, text, numeric, numeric, numeric, jsonb) from public, anon, authenticated;
exception when undefined_function then
  null;
end $$;
do $$
begin
  revoke execute on function public.core_complete_order(text, text, text, text, numeric, numeric, numeric, jsonb, text, text) from public, anon, authenticated;
exception when undefined_function then
  null;
end $$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, email, balance, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'username', ''), split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.email, ''),
    0.00,
    'USER'
  ) on conflict (id) do nothing;
  return new;
end;
$$;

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
  v_assigned_key text;
  v_qty int;
  v_i int;
  v_delivered jsonb := '[]'::jsonb;
  v_low_stock jsonb := '[]'::jsonb;
  v_rem int;
  v_coupon record;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if p_total_eur is null or p_total_eur < 0 then
    raise exception 'Invalid total';
  end if;

  insert into public.profiles (id, username, email, balance)
  select u.id, coalesce(nullif(u.raw_user_meta_data->>'username', ''), split_part(u.email, '@', 1)), coalesce(u.email, ''), 0
  from auth.users u where u.id = v_uid
  on conflict (id) do nothing;

  select balance, is_banned into v_balance, v_banned
  from public.profiles
  where id = v_uid
  for update;

  -- The profile row lock serializes retries for the same account.
  if exists (select 1 from public.orders where id = p_order_id) then
    if not exists (
      select 1 from public.orders
      where id = p_order_id and user_id = v_uid and lower(payment_method) = lower(p_payment_method)
        and total_eur = p_total_eur and status = 'delivered'
    ) then
      raise exception 'Conflicting order settlement';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'title', product_name, 'route', product_route, 'variantLabel', variant_label,
      'qty', quantity, 'key', license_key
    )), '[]'::jsonb) into v_delivered
    from public.user_products where order_id = p_order_id and user_id = v_uid;
    return jsonb_build_object('ok', true, 'orderId', p_order_id, 'balance', v_balance, 'items', v_delivered);
  end if;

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

  -- For each item, pull real Available key(s) from license_keys pool when stocked; fallback to provided key
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(1, coalesce((v_item->>'qty')::int, 1));
    v_prod_id := null;
    v_tier_id := null;

    select id into v_prod_id from public.products
    where route = coalesce(v_item->>'route', '') or lower(name) = lower(coalesce(v_item->>'title', ''))
    limit 1;

    if v_prod_id is not null then
      select id into v_tier_id from public.product_tiers
      where product_id = v_prod_id and lower(label) = lower(coalesce(v_item->>'variantLabel', ''))
      limit 1;
    end if;

    v_assigned_key := null;
    if v_prod_id is not null then
      select id, key_value into v_key_row
      from public.license_keys
      where product_id = v_prod_id
        and (tier_id = v_tier_id or v_tier_id is null or tier_id is null)
        and status = 'Available'
      order by created_at asc
      for update skip locked
      limit 1;

      if found then
        v_assigned_key := v_key_row.key_value;
        update public.license_keys
        set status = 'Sold',
            order_id = p_order_id,
            buyer_email = coalesce(p_email, ''),
            sold_at = now()
        where id = v_key_row.id;

        select count(*) into v_rem
        from public.license_keys
        where product_id = v_prod_id and status = 'Available';

        if v_rem < 5 then
          v_low_stock := v_low_stock || jsonb_build_array(jsonb_build_object(
            'product', coalesce(v_item->>'title', 'Product'),
            'remaining', v_rem
          ));
        end if;
      end if;
    end if;

    if v_assigned_key is null then
      v_assigned_key := coalesce(nullif(v_item->>'key', ''), 'CORE-' || upper(substr(md5(gen_random_uuid()::text), 1, 12)));
    end if;

    insert into public.user_products (
      user_id, order_id, product_route, product_name,
      variant_label, quantity, license_key, status
    ) values (
      v_uid,
      p_order_id,
      coalesce(v_item->>'route', ''),
      coalesce(v_item->>'title', 'Product'),
      coalesce(v_item->>'variantLabel', 'Standard'),
      v_qty,
      v_assigned_key,
      'active'
    );

    v_delivered := v_delivered || jsonb_build_array(jsonb_build_object(
      'title', coalesce(v_item->>'title', 'Product'),
      'route', coalesce(v_item->>'route', ''),
      'variantLabel', coalesce(v_item->>'variantLabel', 'Standard'),
      'qty', v_qty,
      'key', v_assigned_key
    ));
  end loop;

  return jsonb_build_object(
    'ok', true,
    'orderId', p_order_id,
    'balance', v_balance,
    'items', v_delivered,
    'lowStock', v_low_stock
  );
end;
$$;

revoke execute on function public.core_settle_order(uuid, text, text, text, text, numeric, numeric, numeric, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.core_settle_order(uuid, text, text, text, text, numeric, numeric, numeric, jsonb, text, text) to service_role;

commit;
