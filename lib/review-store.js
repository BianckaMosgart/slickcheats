'use strict';

const CACHE_TTL_MS = 30_000;

function formatReviewDate(ts) {
  const d = ts ? new Date(ts) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function defaultAuthorFromOrder(order, user) {
  const uName = String((user && user.username) || (order && order.username) || '').trim();
  if (uName && uName.toLowerCase() !== 'guest' && uName.length >= 2) {
    return uName.slice(0, 32);
  }
  const email = String((order && order.email) || (user && user.email) || '').trim();
  if (email.includes('@')) {
    const local = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '');
    if (local.length >= 2) return local.slice(0, 18);
  }
  return 'Verified Buyer';
}

function sanitizeRating(raw) {
  const n = parseInt(raw, 10);
  if (!Number.isInteger(n) || n < 1 || n > 5) return null;
  return n;
}

function sanitizeText(raw, maxLen) {
  return String(raw == null ? '' : raw)
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function rowToReview(r) {
  if (!r) return null;
  return {
    id: r.id,
    orderId: r.order_id || null,
    userId: r.user_id || null,
    author: r.author || 'Verified Buyer',
    email: r.email || '',
    productName: r.product_name || '',
    rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
    quote: r.quote || '',
    adminReply: r.admin_reply || '',
    adminRepliedBy: r.admin_replied_by || '',
    adminRepliedAt: r.admin_replied_at || null,
    isPublished: r.is_published !== false,
    createdAt: r.created_at || null,
    updatedAt: r.updated_at || null,
    date: formatReviewDate(r.created_at),
    isLive: true,
  };
}

function createReviewStore({ dbCtx }) {
  const { query } = dbCtx;
  let schemaReadyPromise = null;
  let publishedCache = { at: 0, list: [] };

  function invalidateCache() {
    publishedCache = { at: 0, list: [] };
  }

  async function ensureSchema() {
    if (schemaReadyPromise) return schemaReadyPromise;
    schemaReadyPromise = (async () => {
      await query(`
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
        )
      `);
      await query(`
        CREATE INDEX IF NOT EXISTS idx_customer_reviews_pub_created
          ON public.customer_reviews (is_published, created_at DESC)
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
    return schemaReadyPromise;
  }

  async function listPublished({ force = false } = {}) {
    const now = Date.now();
    if (!force && publishedCache.at > 0 && now - publishedCache.at < CACHE_TTL_MS) {
      return publishedCache.list;
    }
    try {
      await ensureSchema();
      const { rows } = await query(
        `SELECT id, order_id, user_id, author, product_name, rating, quote,
                admin_reply, admin_replied_by, admin_replied_at, is_published, created_at, updated_at
           FROM public.customer_reviews
          WHERE is_published = true
          ORDER BY created_at DESC
          LIMIT 500`
      );
      const list = (rows || []).map(rowToReview);
      publishedCache = { at: now, list };
      return list;
    } catch {
      return publishedCache.list || [];
    }
  }

  async function getByOrderId(orderId) {
    const cleanId = sanitizeText(orderId, 80);
    if (!cleanId) return null;
    try {
      await ensureSchema();
      const { rows } = await query(
        `SELECT * FROM public.customer_reviews WHERE order_id = $1 LIMIT 1`,
        [cleanId]
      );
      return rowToReview(rows && rows[0]);
    } catch {
      return null;
    }
  }

  async function getReviewedOrderIds(orderIds = []) {
    const clean = [...new Set((orderIds || []).map((x) => sanitizeText(x, 80)).filter(Boolean))].slice(0, 200);
    if (!clean.length) return new Map();
    try {
      await ensureSchema();
      const { rows } = await query(
        `SELECT order_id, rating, admin_reply FROM public.customer_reviews WHERE order_id = ANY($1::text[])`,
        [clean]
      );
      const map = new Map();
      for (const r of (rows || [])) {
        map.set(r.order_id, { rating: Number(r.rating) || 5, hasReply: Boolean(r.admin_reply) });
      }
      return map;
    } catch {
      return new Map();
    }
  }

  async function upsertOrderReview({ order, user = null, author, rating, quote }) {
    if (!order || !order.orderId) return { ok: false, status: 404, error: 'Order not found.' };
    if (order.status !== 'paid') {
      return { ok: false, status: 409, error: 'Feedback can only be left after your order is paid and delivered.' };
    }
    const cleanRating = sanitizeRating(rating);
    if (!cleanRating) return { ok: false, status: 400, error: 'Please select a rating between 1 and 5 stars.' };

    const cleanQuote = sanitizeText(quote, 600);
    if (cleanQuote.length < 3) {
      return { ok: false, status: 400, error: 'Please write at least 3 characters of feedback.' };
    }

    const rawAuthor = sanitizeText(author, 32);
    const cleanAuthor = rawAuthor.length >= 2 ? rawAuthor : defaultAuthorFromOrder(order, user);
    const items = (order.deliveredItems && order.deliveredItems.length) ? order.deliveredItems : (order.items || []);
    const productName = [...new Set(items.map((it) => String(it.title || '').trim()).filter(Boolean))].join(', ').slice(0, 120);
    const email = sanitizeText(order.email || (user && user.email) || '', 160);
    const userId = (order.userId || (user && user.id) || null);

    await ensureSchema();
    const { rows } = await query(
      `INSERT INTO public.customer_reviews (order_id, user_id, author, email, product_name, rating, quote, is_published)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true)
       ON CONFLICT (order_id) DO UPDATE SET
         author = EXCLUDED.author,
         rating = EXCLUDED.rating,
         quote = EXCLUDED.quote,
         product_name = CASE WHEN public.customer_reviews.product_name = '' THEN EXCLUDED.product_name ELSE public.customer_reviews.product_name END,
         updated_at = now()
       RETURNING *`,
      [order.orderId, userId, cleanAuthor, email, productName, cleanRating, cleanQuote]
    );
    invalidateCache();
    return { ok: true, review: rowToReview(rows && rows[0]) };
  }

  async function listAllAdmin({ q = '', rating = '', status = '' } = {}) {
    await ensureSchema();
    const { rows } = await query(
      `SELECT * FROM public.customer_reviews ORDER BY created_at DESC LIMIT 500`
    );
    const all = (rows || []).map(rowToReview);

    let sumRating = 0;
    let published = 0;
    let hidden = 0;
    let replied = 0;
    for (const r of all) {
      sumRating += r.rating;
      if (r.isPublished) published++;
      else hidden++;
      if (r.adminReply) replied++;
    }

    let filtered = all;
    const cleanQ = String(q || '').trim().toLowerCase();
    if (cleanQ) {
      filtered = filtered.filter((r) =>
        (r.author || '').toLowerCase().includes(cleanQ)
        || (r.email || '').toLowerCase().includes(cleanQ)
        || (r.orderId || '').toLowerCase().includes(cleanQ)
        || (r.productName || '').toLowerCase().includes(cleanQ)
        || (r.quote || '').toLowerCase().includes(cleanQ)
        || (r.adminReply || '').toLowerCase().includes(cleanQ)
      );
    }
    const rNum = parseInt(rating, 10);
    if (Number.isInteger(rNum) && rNum >= 1 && rNum <= 5) {
      filtered = filtered.filter((r) => r.rating === rNum);
    }
    if (status === 'published') filtered = filtered.filter((r) => r.isPublished);
    else if (status === 'hidden') filtered = filtered.filter((r) => !r.isPublished);
    else if (status === 'replied') filtered = filtered.filter((r) => Boolean(r.adminReply));
    else if (status === 'unreplied') filtered = filtered.filter((r) => !r.adminReply);

    return {
      reviews: filtered,
      stats: {
        total: all.length,
        published,
        hidden,
        replied,
        avgRating: all.length ? Math.round((sumRating / all.length) * 10) / 10 : 5.0,
      },
    };
  }

  async function createAdminReview({ author, productName = '', rating, quote, adminReply = '', adminRepliedBy = '', isPublished = true }) {
    const cleanRating = sanitizeRating(rating);
    if (!cleanRating) return { ok: false, status: 400, error: 'Rating must be between 1 and 5.' };
    const cleanAuthor = sanitizeText(author, 32);
    if (cleanAuthor.length < 2) return { ok: false, status: 400, error: 'Author name is required (min 2 chars).' };
    const cleanQuote = sanitizeText(quote, 600);
    if (cleanQuote.length < 3) return { ok: false, status: 400, error: 'Feedback text is required (min 3 chars).' };
    const cleanProd = sanitizeText(productName, 120);
    const cleanReply = sanitizeText(adminReply, 600);

    await ensureSchema();
    const { rows } = await query(
      `INSERT INTO public.customer_reviews (
         order_id, author, email, product_name, rating, quote,
         admin_reply, admin_replied_by, admin_replied_at, is_published
       ) VALUES (NULL, $1, '', $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        cleanAuthor,
        cleanProd,
        cleanRating,
        cleanQuote,
        cleanReply,
        cleanReply ? sanitizeText(adminRepliedBy || 'SlickCheats Team', 64) : '',
        cleanReply ? new Date().toISOString() : null,
        isPublished !== false,
      ]
    );
    invalidateCache();
    return { ok: true, review: rowToReview(rows && rows[0]) };
  }

  async function updateAdminReview(id, fields = {}, adminActor = 'SlickCheats Team') {
    const cleanId = sanitizeText(id, 64);
    if (!/^[a-f0-9-]{36}$/i.test(cleanId)) {
      return { ok: false, status: 400, error: 'Invalid review ID.' };
    }
    await ensureSchema();
    const existingRes = await query('SELECT * FROM public.customer_reviews WHERE id = $1 LIMIT 1', [cleanId]);
    const existing = existingRes.rows && existingRes.rows[0];
    if (!existing) return { ok: false, status: 404, error: 'Review not found.' };

    const nextAuthor = fields.author !== undefined ? sanitizeText(fields.author, 32) : existing.author;
    if (nextAuthor.length < 2) return { ok: false, status: 400, error: 'Author name must be at least 2 characters.' };

    const nextRating = fields.rating !== undefined ? sanitizeRating(fields.rating) : Number(existing.rating);
    if (!nextRating) return { ok: false, status: 400, error: 'Rating must be between 1 and 5.' };

    const nextQuote = fields.quote !== undefined ? sanitizeText(fields.quote, 600) : existing.quote;
    if (nextQuote.length < 3) return { ok: false, status: 400, error: 'Feedback text must be at least 3 characters.' };

    const nextProduct = fields.product_name !== undefined
      ? sanitizeText(fields.product_name, 120)
      : (fields.productName !== undefined ? sanitizeText(fields.productName, 120) : existing.product_name);

    const nextPublished = fields.is_published !== undefined
      ? Boolean(fields.is_published)
      : (fields.isPublished !== undefined ? Boolean(fields.isPublished) : existing.is_published !== false);

    let nextReply = existing.admin_reply || '';
    let nextRepliedBy = existing.admin_replied_by || '';
    let nextRepliedAt = existing.admin_replied_at || null;
    if (fields.admin_reply !== undefined || fields.adminReply !== undefined) {
      const rawReply = fields.admin_reply !== undefined ? fields.admin_reply : fields.adminReply;
      nextReply = sanitizeText(rawReply, 600);
      if (nextReply) {
        nextRepliedBy = sanitizeText(adminActor || 'SlickCheats Team', 64);
        nextRepliedAt = new Date().toISOString();
      } else {
        nextRepliedBy = '';
        nextRepliedAt = null;
      }
    }

    const { rows } = await query(
      `UPDATE public.customer_reviews
          SET author = $2,
              product_name = $3,
              rating = $4,
              quote = $5,
              admin_reply = $6,
              admin_replied_by = $7,
              admin_replied_at = $8,
              is_published = $9,
              updated_at = now()
        WHERE id = $1
        RETURNING *`,
      [cleanId, nextAuthor, nextProduct, nextRating, nextQuote, nextReply, nextRepliedBy, nextRepliedAt, nextPublished]
    );
    invalidateCache();
    return { ok: true, review: rowToReview(rows && rows[0]) };
  }

  async function deleteAdminReview(id) {
    const cleanId = sanitizeText(id, 64);
    if (!/^[a-f0-9-]{36}$/i.test(cleanId)) {
      return { ok: false, status: 400, error: 'Invalid review ID.' };
    }
    await ensureSchema();
    const { rows } = await query('DELETE FROM public.customer_reviews WHERE id = $1 RETURNING id, order_id, author', [cleanId]);
    if (!rows || !rows.length) return { ok: false, status: 404, error: 'Review not found.' };
    invalidateCache();
    return { ok: true, deleted: rows[0] };
  }

  return {
    ensureSchema,
    listPublished,
    getByOrderId,
    getReviewedOrderIds,
    upsertOrderReview,
    listAllAdmin,
    createAdminReview,
    updateAdminReview,
    deleteAdminReview,
    invalidateCache,
  };
}

module.exports = { createReviewStore };
