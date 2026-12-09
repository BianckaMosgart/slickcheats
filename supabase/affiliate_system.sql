-- SlickCheats Affiliate Tracking System (auto-applied on server boot as well)
begin;
create schema if not exists shop_runtime;

CREATE TABLE IF NOT EXISTS shop_runtime.affiliate_links (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT '',
  owner_email TEXT NOT NULL DEFAULT '',
  target_route TEXT NOT NULL DEFAULT '/',
  commission_pct DOUBLE PRECISION NOT NULL DEFAULT 15,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_runtime.affiliate_clicks (
  click_id TEXT PRIMARY KEY,
  affiliate_code TEXT NOT NULL REFERENCES shop_runtime.affiliate_links(code) ON DELETE CASCADE,
  visitor_hash TEXT NOT NULL,
  landing_path TEXT NOT NULL DEFAULT '/',
  referer TEXT NOT NULL DEFAULT '',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at BIGINT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_aff_clicks_code_ts ON shop_runtime.affiliate_clicks(affiliate_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_aff_clicks_dedup ON shop_runtime.affiliate_clicks(affiliate_code, visitor_hash, is_verified, created_at DESC);

CREATE TABLE IF NOT EXISTS shop_runtime.affiliate_order_refs (
  order_id TEXT PRIMARY KEY,
  affiliate_code TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_runtime.affiliate_conversions (
  order_id TEXT PRIMARY KEY,
  affiliate_code TEXT NOT NULL REFERENCES shop_runtime.affiliate_links(code) ON DELETE CASCADE,
  buyer_email TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT '',
  order_total_eur DOUBLE PRECISION NOT NULL DEFAULT 0,
  commission_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  commission_eur DOUBLE PRECISION NOT NULL DEFAULT 0,
  items_json TEXT NOT NULL DEFAULT '[]',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_aff_conv_code_ts ON shop_runtime.affiliate_conversions(affiliate_code, created_at DESC);
commit;
