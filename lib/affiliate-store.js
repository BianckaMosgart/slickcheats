'use strict';

const crypto = require('node:crypto');
const sec = require('./security');

const BOT_UA_RE = /bot|crawl|spider|slurp|discordbot|twitterbot|slackbot|telegrambot|whatsapp|facebookexternalhit|linkedinbot|preview|curl\/|wget\/|python-requests|go-http-client|headlesschrome|lighthouse|pingdom|uptimerobot/i;

function normalizeCode(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
}

function normalizeTargetRoute(raw, catalog = null) {
  const s = String(raw || '/').trim();
  if (!s || s === '/' || s === '/store/') return s || '/';
  if (s.startsWith('/store/') && s.endsWith('/') && !s.includes('..') && !s.includes('//')) {
    if (!catalog || catalog[s]) return s;
  }
  return '/';
}

function signClickToken(clickId, code) {
  const secret = process.env.APP_SIGNING_SECRET || 'slickcheats-aff-secret';
  const payload = `${clickId}.${code}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url').slice(0, 22);
  return `${payload}.${sig}`;
}

function verifyClickToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [clickId, code, sig] = parts;
  if (!clickId || !code || !sig) return null;
  const expected = signClickToken(clickId, code).split('.')[2];
  if (!sec.timingSafeEq(sig, expected)) return null;
  return { clickId, code };
}

function signAdminSession(expMs) {
  const secret = process.env.APP_SIGNING_SECRET || 'slickcheats-aff-secret';
  const payload = `affadmin.${expMs}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminSession(cookieVal) {
  const parts = String(cookieVal || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'affadmin') return false;
  const expMs = Number(parts[1]);
  if (!Number.isFinite(expMs) || expMs < Date.now()) return false;
  const expected = signAdminSession(expMs).split('.')[2];
  return sec.timingSafeEq(parts[2], expected);
}

function hashVisitor(ip, userAgent) {
  const secret = process.env.APP_SIGNING_SECRET || 'slickcheats-aff-secret';
  return crypto
    .createHmac('sha256', secret)
    .update(`${String(ip || '')}|${String(userAgent || '').slice(0, 200)}`)
    .digest('hex')
    .slice(0, 32);
}

function isLikelyBot(userAgent) {
  const ua = String(userAgent || '').trim();
  if (!ua || ua.length < 12) return true;
  return BOT_UA_RE.test(ua);
}

function createAffiliateStore({ dbCtx }) {
  const { query } = dbCtx;

  async function ensureSchema() {
    await query('CREATE SCHEMA IF NOT EXISTS shop_runtime');
    await query(`
      CREATE TABLE IF NOT EXISTS shop_runtime.affiliate_links (
        code TEXT PRIMARY KEY,
        label TEXT NOT NULL DEFAULT '',
        owner_email TEXT NOT NULL DEFAULT '',
        target_route TEXT NOT NULL DEFAULT '/',
        commission_pct DOUBLE PRECISION NOT NULL DEFAULT 15,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      )
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS shop_runtime.affiliate_clicks (
        click_id TEXT PRIMARY KEY,
        affiliate_code TEXT NOT NULL REFERENCES shop_runtime.affiliate_links(code) ON DELETE CASCADE,
        visitor_hash TEXT NOT NULL,
        landing_path TEXT NOT NULL DEFAULT '/',
        referer TEXT NOT NULL DEFAULT '',
        is_verified BOOLEAN NOT NULL DEFAULT FALSE,
        verified_at BIGINT,
        created_at BIGINT NOT NULL
      )
    `);
    await query('CREATE INDEX IF NOT EXISTS idx_aff_clicks_code_ts ON shop_runtime.affiliate_clicks(affiliate_code, created_at DESC)');
    await query('CREATE INDEX IF NOT EXISTS idx_aff_clicks_dedup ON shop_runtime.affiliate_clicks(affiliate_code, visitor_hash, is_verified, created_at DESC)');
    await query(`
      CREATE TABLE IF NOT EXISTS shop_runtime.affiliate_order_refs (
        order_id TEXT PRIMARY KEY,
        affiliate_code TEXT NOT NULL,
        created_at BIGINT NOT NULL
      )
    `);
    await query(`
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
      )
    `);
    await query('CREATE INDEX IF NOT EXISTS idx_aff_conv_code_ts ON shop_runtime.affiliate_conversions(affiliate_code, created_at DESC)');
  }

  async function getLink(rawCode) {
    const code = normalizeCode(rawCode);
    if (!code) return null;
    const { rows } = await query('SELECT * FROM shop_runtime.affiliate_links WHERE code = $1', [code]);
    return rows[0] || null;
  }

  async function createLink({ code: rawCode, label, ownerEmail, targetRoute, commissionPct }, catalog) {
    const code = normalizeCode(rawCode);
    if (!code || code.length < 2) {
      return { ok: false, error: 'Affiliate code must be 2–32 characters (letters, numbers, - or _).' };
    }
    const existing = await getLink(code);
    if (existing) {
      return { ok: false, error: `Affiliate code "${code}" already exists.` };
    }
    const pct = Math.max(0, Math.min(80, Number.isFinite(Number(commissionPct)) ? Number(commissionPct) : 15));
    const route = normalizeTargetRoute(targetRoute, catalog);
    const cleanLabel = String(label || code).trim().slice(0, 80);
    const cleanEmail = String(ownerEmail || '').trim().toLowerCase().slice(0, 120);
    const now = Date.now();
    await query(
      `INSERT INTO shop_runtime.affiliate_links (code, label, owner_email, target_route, commission_pct, active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7)`,
      [code, cleanLabel, cleanEmail, route, pct, now, now]
    );
    return { ok: true, link: await getLink(code) };
  }

  async function updateLink(rawCode, updates, catalog) {
    const code = normalizeCode(rawCode);
    const cur = await getLink(code);
    if (!cur) return { ok: false, error: 'Affiliate link not found.' };
    const nextLabel = updates.label !== undefined ? String(updates.label).trim().slice(0, 80) : cur.label;
    const nextEmail = updates.ownerEmail !== undefined ? String(updates.ownerEmail).trim().toLowerCase().slice(0, 120) : cur.owner_email;
    const nextRoute = updates.targetRoute !== undefined ? normalizeTargetRoute(updates.targetRoute, catalog) : cur.target_route;
    const nextPct = updates.commissionPct !== undefined
      ? Math.max(0, Math.min(80, Number(updates.commissionPct) || 0))
      : Number(cur.commission_pct);
    const nextActive = updates.active !== undefined ? Boolean(updates.active) : Boolean(cur.active);
    await query(
      `UPDATE shop_runtime.affiliate_links
       SET label = $2, owner_email = $3, target_route = $4, commission_pct = $5, active = $6, updated_at = $7
       WHERE code = $1`,
      [code, nextLabel, nextEmail, nextRoute, nextPct, nextActive, Date.now()]
    );
    return { ok: true, link: await getLink(code) };
  }

  async function deleteLink(rawCode) {
    const code = normalizeCode(rawCode);
    if (!code) return { ok: false, error: 'Missing affiliate code.' };
    const r = await query('DELETE FROM shop_runtime.affiliate_links WHERE code = $1', [code]);
    return { ok: r.rowCount > 0 };
  }

  async function recordClick({ code: rawCode, ip, userAgent, landingPath = '/', referer = '' }) {
    const link = await getLink(rawCode);
    if (!link || !link.active) return { recorded: false, link: null };
    if (isLikelyBot(userAgent)) {
      return { recorded: false, botSkipped: true, link };
    }
    const clickId = crypto.randomBytes(12).toString('hex');
    const visitorHash = hashVisitor(ip, userAgent);
    const now = Date.now();
    await query(
      `INSERT INTO shop_runtime.affiliate_clicks (click_id, affiliate_code, visitor_hash, landing_path, referer, is_verified, created_at)
       VALUES ($1, $2, $3, $4, $5, FALSE, $6)`,
      [clickId, link.code, visitorHash, String(landingPath || '/').slice(0, 160), String(referer || '').slice(0, 240), now]
    );
    return {
      recorded: true,
      link,
      clickId,
      verifyToken: signClickToken(clickId, link.code),
    };
  }

  async function verifyClick({ token, ip, userAgent }) {
    if (isLikelyBot(userAgent)) return { ok: false, reason: 'bot' };
    const parsed = verifyClickToken(token);
    if (!parsed) return { ok: false, reason: 'invalid_token' };
    const { rows } = await query(
      'SELECT * FROM shop_runtime.affiliate_clicks WHERE click_id = $1 AND affiliate_code = $2',
      [parsed.clickId, parsed.code]
    );
    const row = rows[0];
    if (!row) return { ok: false, reason: 'not_found' };
    if (row.is_verified) return { ok: true, alreadyVerified: true };

    const visitorHash = hashVisitor(ip, userAgent);
    if (row.visitor_hash !== visitorHash) {
      return { ok: false, reason: 'visitor_mismatch' };
    }

    // Unique human dedup: at most 1 verified click per (affiliate_code, visitor_hash) every 24h
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const dup = await query(
      `SELECT 1 FROM shop_runtime.affiliate_clicks
       WHERE affiliate_code = $1 AND visitor_hash = $2 AND is_verified = TRUE AND created_at > $3
       LIMIT 1`,
      [row.affiliate_code, visitorHash, dayAgo]
    );
    if (dup.rowCount > 0) {
      return { ok: true, deduplicated: true };
    }

    await query(
      'UPDATE shop_runtime.affiliate_clicks SET is_verified = TRUE, verified_at = $2 WHERE click_id = $1',
      [row.click_id, Date.now()]
    );
    return { ok: true, verified: true };
  }

  async function attachOrderRef(orderId, rawCode) {
    const code = normalizeCode(rawCode);
    if (!orderId || !code) return false;
    const link = await getLink(code);
    if (!link || !link.active) return false;
    await query(
      `INSERT INTO shop_runtime.affiliate_order_refs (order_id, affiliate_code, created_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (order_id) DO NOTHING`,
      [String(orderId), link.code, Date.now()]
    );
    return true;
  }

  async function recordConversion(order) {
    if (!order || !order.orderId) return { ok: false };
    const refRes = await query(
      'SELECT affiliate_code FROM shop_runtime.affiliate_order_refs WHERE order_id = $1',
      [String(order.orderId)]
    );
    const code = refRes.rows[0]?.affiliate_code;
    if (!code) return { ok: false, reason: 'no_ref' };

    const link = await getLink(code);
    if (!link) return { ok: false, reason: 'link_deleted' };

    // Self-referral guard
    const buyerEmail = String(order.email || '').trim().toLowerCase();
    if (link.owner_email && buyerEmail && link.owner_email === buyerEmail) {
      return { ok: false, reason: 'self_referral_blocked' };
    }

    const totalEur = Math.max(0, Number(order.totalEur || 0));
    const pct = Math.max(0, Number(link.commission_pct || 0));
    const commEur = Math.round(totalEur * (pct / 100) * 100) / 100;
    const items = Array.isArray(order.items) ? order.items : [];

    const ins = await query(
      `INSERT INTO shop_runtime.affiliate_conversions
         (order_id, affiliate_code, buyer_email, payment_method, order_total_eur, commission_pct, commission_eur, items_json, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (order_id) DO NOTHING`,
      [
        String(order.orderId),
        link.code,
        buyerEmail,
        String(order.paymentMethod || ''),
        totalEur,
        pct,
        commEur,
        JSON.stringify(items),
        Date.now(),
      ]
    );
    return { ok: true, inserted: ins.rowCount === 1, code: link.code, commissionEur: commEur };
  }

  async function getDashboardData(catalog = {}) {
    const [linksRes, clicksRes, convRes] = await Promise.all([
      query('SELECT * FROM shop_runtime.affiliate_links ORDER BY created_at DESC'),
      query(`
        SELECT affiliate_code,
               COUNT(*)::int AS total_clicks,
               SUM(CASE WHEN is_verified THEN 1 ELSE 0 END)::int AS verified_clicks
        FROM shop_runtime.affiliate_clicks
        GROUP BY affiliate_code
      `),
      query('SELECT * FROM shop_runtime.affiliate_conversions ORDER BY created_at DESC LIMIT 500'),
    ]);

    const clickMap = new Map();
    for (const row of clicksRes.rows) {
      clickMap.set(row.affiliate_code, {
        totalClicks: Number(row.total_clicks || 0),
        verifiedClicks: Number(row.verified_clicks || 0),
      });
    }

    const perLinkSales = new Map();
    const globalProductMap = new Map();
    const recentSales = [];

    for (const c of convRes.rows) {
      let items = [];
      try { items = JSON.parse(c.items_json || '[]'); } catch {}

      const bucket = perLinkSales.get(c.affiliate_code) || {
        salesCount: 0,
        revenueEur: 0,
        commissionEur: 0,
        products: new Map(),
      };
      bucket.salesCount += 1;
      bucket.revenueEur = Math.round((bucket.revenueEur + Number(c.order_total_eur || 0)) * 100) / 100;
      bucket.commissionEur = Math.round((bucket.commissionEur + Number(c.commission_eur || 0)) * 100) / 100;

      for (const it of items) {
        const pKey = `${it.title || 'Item'} · ${it.variantLabel || 'Standard'}`;
        const qty = Number(it.qty || 1);
        const lineEur = Number(it.lineTotalEur || 0);

        const pPrev = bucket.products.get(pKey) || { label: pKey, qty: 0, revenueEur: 0 };
        pPrev.qty += qty;
        pPrev.revenueEur = Math.round((pPrev.revenueEur + lineEur) * 100) / 100;
        bucket.products.set(pKey, pPrev);

        const gPrev = globalProductMap.get(pKey) || { label: pKey, qty: 0, revenueEur: 0, affiliates: new Set() };
        gPrev.qty += qty;
        gPrev.revenueEur = Math.round((gPrev.revenueEur + lineEur) * 100) / 100;
        gPrev.affiliates.add(c.affiliate_code);
        globalProductMap.set(pKey, gPrev);
      }

      perLinkSales.set(c.affiliate_code, bucket);
      recentSales.push({
        orderId: c.order_id,
        affiliateCode: c.affiliate_code,
        buyerEmail: c.buyer_email,
        paymentMethod: c.payment_method,
        orderTotalEur: Number(c.order_total_eur || 0),
        commissionPct: Number(c.commission_pct || 0),
        commissionEur: Number(c.commission_eur || 0),
        items,
        createdAt: Number(c.created_at || 0),
      });
    }

    let sumClicks = 0;
    let sumVerified = 0;
    let sumSales = 0;
    let sumRevenueEur = 0;
    let sumCommissionEur = 0;

    const links = linksRes.rows.map((l) => {
      const ck = clickMap.get(l.code) || { totalClicks: 0, verifiedClicks: 0 };
      const sl = perLinkSales.get(l.code) || { salesCount: 0, revenueEur: 0, commissionEur: 0, products: new Map() };
      sumClicks += ck.totalClicks;
      sumVerified += ck.verifiedClicks;
      sumSales += sl.salesCount;
      sumRevenueEur = Math.round((sumRevenueEur + sl.revenueEur) * 100) / 100;
      sumCommissionEur = Math.round((sumCommissionEur + sl.commissionEur) * 100) / 100;

      const targetProd = l.target_route && l.target_route !== '/' ? catalog[l.target_route] : null;
      return {
        code: l.code,
        label: l.label || l.code,
        ownerEmail: l.owner_email || '',
        targetRoute: l.target_route || '/',
        targetLabel: targetProd ? targetProd.title : (l.target_route === '/store/' ? 'All Products (/store/)' : 'Entire Store (/)'),
        commissionPct: Number(l.commission_pct || 0),
        active: Boolean(l.active),
        createdAt: Number(l.created_at || 0),
        totalClicks: ck.totalClicks,
        verifiedClicks: ck.verifiedClicks,
        salesCount: sl.salesCount,
        conversionRate: ck.verifiedClicks > 0 ? Math.round((sl.salesCount / ck.verifiedClicks) * 1000) / 10 : 0,
        revenueEur: sl.revenueEur,
        commissionEur: sl.commissionEur,
        productsSold: [...sl.products.values()].sort((a, b) => b.qty - a.qty),
      };
    });

    const productBreakdown = [...globalProductMap.values()]
      .map((p) => ({ label: p.label, qty: p.qty, revenueEur: p.revenueEur, affiliateCount: p.affiliates.size }))
      .sort((a, b) => b.revenueEur - a.revenueEur);

    const catalogOptions = Object.entries(catalog || {}).map(([route, prod]) => ({
      route,
      title: prod.title || route,
    }));

    return {
      totals: {
        links: links.length,
        totalClicks: sumClicks,
        verifiedClicks: sumVerified,
        verifiedRate: sumClicks > 0 ? Math.round((sumVerified / sumClicks) * 1000) / 10 : 0,
        salesCount: sumSales,
        conversionRate: sumVerified > 0 ? Math.round((sumSales / sumVerified) * 1000) / 10 : 0,
        revenueEur: sumRevenueEur,
        commissionEur: sumCommissionEur,
      },
      links,
      productBreakdown,
      recentSales: recentSales.slice(0, 100),
      catalogOptions,
    };
  }

  return {
    ensureSchema,
    getLink,
    createLink,
    updateLink,
    deleteLink,
    recordClick,
    verifyClick,
    attachOrderRef,
    recordConversion,
    getDashboardData,
  };
}

module.exports = {
  createAffiliateStore,
  normalizeCode,
  signAdminSession,
  verifyAdminSession,
};
