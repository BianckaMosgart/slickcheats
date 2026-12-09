-- ============================================================================
-- CoreShop Supabase Schema: Profiles (Balance), Orders & Owned User Products
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. User Profiles & Account Balance
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null default '',
  email text not null default '',
  balance numeric(12, 2) not null default 0.00 check (balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Orders Table
create table if not exists public.orders (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  payment_method text not null,
  currency text not null default 'EUR',
  subtotal_eur numeric(12, 2) not null default 0.00,
  discount_eur numeric(12, 2) not null default 0.00,
  total_eur numeric(12, 2) not null default 0.00,
  status text not null default 'delivered',
  created_at timestamptz not null default now()
);

-- 3. Owned User Products & License Keys
create table if not exists public.user_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text not null references public.orders(id) on delete cascade,
  product_route text not null default '',
  product_name text not null,
  variant_label text not null default 'Standard',
  quantity integer not null default 1 check (quantity > 0),
  license_key text not null unique,
  status text not null default 'active',
  purchased_at timestamptz not null default now()
);

create index if not exists idx_orders_user_id on public.orders(user_id, created_at desc);
create index if not exists idx_user_products_user_id on public.user_products(user_id, purchased_at desc);

-- 4. Auto-create profile row whenever a new user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, email, balance)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'username', ''), split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    0.00
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill existing auth.users into public.profiles
insert into public.profiles (id, username, email, balance)
select
  u.id,
  coalesce(nullif(u.raw_user_meta_data->>'username', ''), split_part(u.email, '@', 1)),
  coalesce(u.email, ''),
  0.00
from auth.users u
on conflict (id) do nothing;

-- 5. Strict Row Level Security (Users can only READ their own rows; no client tampering)
alter table public.profiles enable row level security;
alter table public.orders enable row level security;
alter table public.user_products enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "orders_select_own" on public.orders;
create policy "orders_select_own"
  on public.orders for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user_products_select_own" on public.user_products;
create policy "user_products_select_own"
  on public.user_products for select
  to authenticated
  using (auth.uid() = user_id);

-- 6. Secure Atomic RPC: Top Up Account Balance
create or replace function public.core_topup_balance(p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_new_balance numeric(12, 2);
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000 then
    raise exception 'Invalid top-up amount';
  end if;

  insert into public.profiles (id, username, email, balance)
  select u.id, coalesce(nullif(u.raw_user_meta_data->>'username', ''), split_part(u.email, '@', 1)), coalesce(u.email, ''), 0
  from auth.users u where u.id = v_uid
  on conflict (id) do nothing;

  update public.profiles
  set balance = round((balance + p_amount)::numeric, 2),
      updated_at = now()
  where id = v_uid
  returning balance into v_new_balance;

  return jsonb_build_object('ok', true, 'balance', v_new_balance);
end;
$$;

revoke execute on function public.core_topup_balance(numeric) from public, anon, authenticated;

-- 7. Secure Atomic RPC: Complete Order (deducts balance atomically & grants owned products)
create or replace function public.core_complete_order(
  p_order_id text,
  p_email text,
  p_payment_method text,
  p_currency text,
  p_subtotal_eur numeric,
  p_discount_eur numeric,
  p_total_eur numeric,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_balance numeric(12, 2);
  v_item jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if p_total_eur < 0 then
    raise exception 'Invalid total';
  end if;

  -- Ensure profile exists and lock row for atomic balance check/deduction
  insert into public.profiles (id, username, email, balance)
  select u.id, coalesce(nullif(u.raw_user_meta_data->>'username', ''), split_part(u.email, '@', 1)), coalesce(u.email, ''), 0
  from auth.users u where u.id = v_uid
  on conflict (id) do nothing;

  select balance into v_balance
  from public.profiles
  where id = v_uid
  for update;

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
    id, user_id, email, payment_method, currency,
    subtotal_eur, discount_eur, total_eur, status
  ) values (
    p_order_id, v_uid, coalesce(p_email, ''), p_payment_method, coalesce(p_currency, 'EUR'),
    round(p_subtotal_eur::numeric, 2), round(p_discount_eur::numeric, 2), round(p_total_eur::numeric, 2), 'delivered'
  );

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    insert into public.user_products (
      user_id, order_id, product_route, product_name,
      variant_label, quantity, license_key, status
    ) values (
      v_uid,
      p_order_id,
      coalesce(v_item->>'route', ''),
      coalesce(v_item->>'title', 'Product'),
      coalesce(v_item->>'variantLabel', 'Standard'),
      greatest(1, coalesce((v_item->>'qty')::int, 1)),
      coalesce(v_item->>'key', ''),
      'active'
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'orderId', p_order_id,
    'balance', v_balance
  );
end;
$$;

revoke execute on function public.core_complete_order(text, text, text, text, numeric, numeric, numeric, jsonb) from public, anon, authenticated;

-- 8. Secure RPC: Update Display Name in profiles + auth metadata
create or replace function public.core_update_profile(p_username text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  update public.profiles
  set username = trim(p_username), updated_at = now()
  where id = v_uid;
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.core_update_profile(text) to authenticated;
