-- ============================================================================
-- CoreShop Security Hardening SQL (Run in Supabase Dashboard -> SQL Editor)
-- 1. Persistent tables for Invoices, Webhook Idempotency, Used TX Hashes,
--    Shopping Carts, and Security Audit Logs (replaces local JSON files)
-- 2. Strict Row Level Security (RLS) across EVERY table
-- 3. Revokes dangerous client-callable RPCs (core_topup_balance)
-- 4. Hardens handle_new_user() so signup metadata CANNOT forge balance/role
-- 5. Atomic FOR UPDATE row-locked RPCs for race-free payments, refunds & coupons
-- ============================================================================

create extension if not exists pgcrypto;

-- ============================================================================
-- A. NEW PERSISTENT SECURITY & BILLING TABLES
-- ============================================================================

create table if not exists public.invoices (
  order_id text primary key,
  invoice_number text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  session_id text,
  email text not null,
  username text not null default 'Customer',
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'cancelled', 'refunded', 'expired', 'late_payment_review')),
  payment_method text not null,
  payment_method_label text not null default '',
  currency text not null default 'EUR',
  subtotal_eur numeric(12, 2) not null check (subtotal_eur >= 0),
  discount_eur numeric(12, 2) not null default 0.00 check (discount_eur >= 0),
  tax_rate_pct numeric(5, 2) not null default 0.00 check (tax_rate_pct >= 0),
  tax_eur numeric(12, 2) not null default 0.00 check (tax_eur >= 0),
  total_eur numeric(12, 2) not null check (total_eur >= 0),
  coupon_code text default '',
  crypto_meta jsonb,
  items jsonb not null default '[]'::jsonb,
  delivered_items jsonb not null default '[]'::jsonb,
  status_history jsonb not null default '[]'::jsonb,
  tx_hash text,
  confirmations integer not null default 0,
  client_ip text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  paid_at timestamptz
);

create index if not exists idx_invoices_user_id on public.invoices(user_id, created_at desc);
create index if not exists idx_invoices_status on public.invoices(status, expires_at);

create table if not exists public.webhook_events (
  event_id text primary key,
  order_id text not null,
  processed_at timestamptz not null default now()
);

create table if not exists public.used_tx_hashes (
  tx_hash text primary key,
  coin text not null,
  order_id text not null,
  amount_received numeric(20, 8),
  recorded_at timestamptz not null default now()
);

create table if not exists public.shopping_carts (
  session_id text primary key,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.security_audit_logs (
  id bigserial primary key,
  ts timestamptz not null default now(),
  actor text not null,
  action text not null,
  order_id text,
  old_status text,
  new_status text,
  details jsonb not null default '{}'::jsonb,
  ip text default ''
);

create index if not exists idx_sec_audit_ts on public.security_audit_logs(ts desc);
create index if not exists idx_sec_audit_order on public.security_audit_logs(order_id);

-- ============================================================================
-- B. STRICT ROW LEVEL SECURITY ON EVERY TABLE
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.orders enable row level security;
alter table public.user_products enable row level security;
alter table public.invoices enable row level security;
alter table public.webhook_events enable row level security;
alter table public.used_tx_hashes enable row level security;
alter table public.shopping_carts enable row level security;
alter table public.security_audit_logs enable row level security;

-- Revoke direct write grants from anon & authenticated on sensitive billing/security tables
revoke insert, update, delete on public.profiles from anon, authenticated;
revoke insert, update, delete on public.orders from anon, authenticated;
revoke insert, update, delete on public.user_products from anon, authenticated;
revoke insert, update, delete on public.invoices from anon, authenticated;
revoke all on public.webhook_events from anon, authenticated;
revoke all on public.used_tx_hashes from anon, authenticated;
revoke all on public.shopping_carts from anon, authenticated;
revoke all on public.security_audit_logs from anon, authenticated;

-- Re-grant SELECT only where RLS policies allow own-row reads
grant select on public.profiles to authenticated;
grant select on public.orders to authenticated;
grant select on public.user_products to authenticated;
grant select on public.invoices to authenticated;

-- Invoices: owner can SELECT own rows only; ADMIN can manage all
drop policy if exists "invoices_select_own" on public.invoices;
create policy "invoices_select_own"
  on public.invoices for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "invoices_admin_all" on public.invoices;
create policy "invoices_admin_all"
  on public.invoices for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Tighten profiles/orders/user_products admin write policies to strictly ADMIN (not STAFF)
drop policy if exists "profiles_admin_all" on public.profiles;
drop policy if exists "profiles_admin_read" on public.profiles;
drop policy if exists "profiles_admin_write" on public.profiles;
create policy "profiles_admin_read"
  on public.profiles for select
  to authenticated
  using (public.is_admin_or_staff());
create policy "profiles_admin_write"
  on public.profiles for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "orders_admin_all" on public.orders;
drop policy if exists "orders_admin_read" on public.orders;
drop policy if exists "orders_admin_write" on public.orders;
create policy "orders_admin_read"
  on public.orders for select
  to authenticated
  using (public.is_admin_or_staff());
create policy "orders_admin_write"
  on public.orders for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "user_products_admin_all" on public.user_products;
drop policy if exists "user_products_admin_read" on public.user_products;
drop policy if exists "user_products_admin_write" on public.user_products;
create policy "user_products_admin_read"
  on public.user_products for select
  to authenticated
  using (public.is_admin_or_staff());
create policy "user_products_admin_write"
  on public.user_products for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Security audit logs: ADMIN read-only (service_role inserts)
drop policy if exists "sec_audit_admin_select" on public.security_audit_logs;
create policy "sec_audit_admin_select"
  on public.security_audit_logs for select
  to authenticated
  using (public.is_admin());

-- ============================================================================
-- C. FIX CRITICAL RPC & TRIGGER VULNERABILITIES
-- ============================================================================

-- 1. Kill self-service balance minting directly against Supabase REST API!
do $$
begin
  revoke execute on function public.core_topup_balance(numeric) from public, anon, authenticated;
exception when undefined_function then
  null;
end $$;

-- 2. Harden handle_new_user() — NEVER trust balance or role from signup metadata!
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

-- 3. Atomic row-locked Webhook Idempotency Claim
create or replace function public.core_claim_webhook_event(p_event_id text, p_order_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted integer;
begin
  insert into public.webhook_events (event_id, order_id)
  values (p_event_id, p_order_id)
  on conflict (event_id) do nothing;
  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$$;
revoke execute on function public.core_claim_webhook_event(text, text) from public, anon, authenticated;

-- 4. Atomic row-locked Coupon Redemption (prevents concurrent double-redeem race)
create or replace function public.core_redeem_coupon_atomic(
  p_code text,
  p_order_id text,
  p_email text,
  p_discount_eur numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon record;
begin
  select * into v_coupon
  from public.coupons
  where upper(code) = upper(trim(p_code)) and is_active = true
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Coupon not found or inactive');
  end if;
  if v_coupon.expires_at is not null and now() > v_coupon.expires_at then
    return jsonb_build_object('ok', false, 'error', 'Coupon expired');
  end if;
  if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
    return jsonb_build_object('ok', false, 'error', 'Coupon usage limit reached');
  end if;

  update public.coupons set used_count = used_count + 1 where id = v_coupon.id;
  insert into public.coupon_redemptions (coupon_id, order_id, user_email, discount_eur)
  values (v_coupon.id, p_order_id, lower(trim(p_email)), greatest(0, coalesce(p_discount_eur, 0)));

  return jsonb_build_object('ok', true, 'coupon_id', v_coupon.id, 'used_count', v_coupon.used_count + 1);
end;
$$;
revoke execute on function public.core_redeem_coupon_atomic(text, text, text, numeric) from public, anon, authenticated;

-- 5. Atomic row-locked Invoice Mark-as-Paid (with single-use TX hash lock + state check)
create or replace function public.core_mark_invoice_paid_atomic(
  p_order_id text,
  p_actor text,
  p_tx_hash text default null,
  p_coin text default null,
  p_amount_received numeric default null,
  p_delivered_items jsonb default '[]'::jsonb,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv record;
  v_tx_rows integer;
begin
  select * into v_inv
  from public.invoices
  where order_id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'error', 'Order not found');
  end if;
  if v_inv.status = 'paid' then
    return jsonb_build_object('ok', true, 'alreadyPaid', true, 'order_id', p_order_id);
  end if;
  if v_inv.status not in ('pending', 'late_payment_review') then
    return jsonb_build_object('ok', false, 'status', 409, 'error', 'Invalid status transition from ' || v_inv.status);
  end if;

  -- Enforce single-use TX hash across all orders
  if p_tx_hash is not null and length(trim(p_tx_hash)) > 0 then
    insert into public.used_tx_hashes (tx_hash, coin, order_id, amount_received)
    values (lower(trim(p_tx_hash)), coalesce(p_coin, 'UNKNOWN'), p_order_id, p_amount_received)
    on conflict (tx_hash) do nothing;
    get diagnostics v_tx_rows = row_count;
    if v_tx_rows = 0 then
      return jsonb_build_object('ok', false, 'status', 409, 'error', 'Transaction hash has already been used for another order');
    end if;
  end if;

  update public.invoices
  set status = 'paid',
      paid_at = now(),
      updated_at = now(),
      tx_hash = coalesce(nullif(trim(p_tx_hash), ''), tx_hash),
      delivered_items = p_delivered_items,
      status_history = status_history || jsonb_build_array(
        jsonb_build_object('at', now(), 'from', v_inv.status, 'to', 'paid', 'actor', p_actor, 'note', p_note)
      )
  where order_id = p_order_id;

  insert into public.security_audit_logs (actor, action, order_id, old_status, new_status, details)
  values (p_actor, 'order.mark_paid', p_order_id, v_inv.status, 'paid', jsonb_build_object('txHash', p_tx_hash, 'note', p_note));

  return jsonb_build_object('ok', true, 'alreadyPaid', false, 'order_id', p_order_id);
end;
$$;
revoke execute on function public.core_mark_invoice_paid_atomic(text, text, text, text, numeric, jsonb, text) from public, anon, authenticated;
