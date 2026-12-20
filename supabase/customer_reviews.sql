-- Customer Feedback & Reviews synced with Supabase
-- Automatically created on server boot by lib/review-store.js; kept here for reference.

CREATE TABLE IF NOT EXISTS public.customer_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT UNIQUE,
  user_id UUID NULL,
  author TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  product_name TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  quote TEXT NOT NULL,
  admin_reply TEXT NOT NULL DEFAULT '',
  admin_replied_by TEXT NOT NULL DEFAULT '',
  admin_replied_at TIMESTAMPTZ NULL,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_reviews_pub_created
  ON public.customer_reviews (is_published, created_at DESC);

ALTER TABLE public.customer_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read published reviews" ON public.customer_reviews;
CREATE POLICY "Public read published reviews"
  ON public.customer_reviews
  FOR SELECT
  USING (is_published = true);
