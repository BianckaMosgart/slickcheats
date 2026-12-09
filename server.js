const http = require('http');
const fs = require('fs');
const path = require('path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const Stripe = require('stripe');

const ROOT = __dirname;
const PORT = parseInt(process.env.PORT || '3000', 10);

// Load .env (server-only secrets — never exposed to browser)
const envPath = path.join(ROOT, '.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  });
}

const sec = require('./lib/security');
const { createDatabase } = require('./lib/db');
const { createShopStorage } = require('./lib/shop-storage');
const { readShopCatalog } = require('./lib/shop-catalog');
const { createOrderStore } = require('./lib/order-store');
const { createAdminHandler } = require('./lib/admin-routes');
const cryptoPay = require('./lib/crypto-payments');
const { createV3Renderer } = require('./lib/ui-v3');
const { createAffiliateStore, signAdminSession, verifyAdminSession } = require('./lib/affiliate-store');
const { renderAffiliateAdminHtml } = require('./lib/affiliate-admin-ui');

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_PUB_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || '';
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || '';
const WEBHOOK_ORDER_PENDING = (process.env.DISCORD_WEBHOOK_ORDER_PENDING || '').trim();
const WEBHOOK_ORDER_COMPLETED = (process.env.DISCORD_WEBHOOK_ORDER_COMPLETED || '').trim();
const STRIPE_SECRET_KEY = (process.env.STRIPE_SECRET_KEY || '').trim();
const STRIPE_PUBLISHABLE_KEY = (process.env.STRIPE_PUBLISHABLE_KEY || '').trim();
const STRIPE_WEBHOOK_SECRET = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
const stripeClient = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY) : null;
const AFFILIATE_ADMIN_PASSWORD = (process.env.AFFILIATE_ADMIN_PASSWORD || 'Busan2509!!').trim();

function getPublicOrigin(req) {
  const host = String(req.headers.host || '').toLowerCase();
  if (host === `localhost:${PORT}` || host === `127.0.0.1:${PORT}`) return `http://${host}`;
  return new URL(process.env.SITE_URL || 'https://slickcheats.com').origin;
}

async function sendOrderWebhook(stage, info) {
  const targetUrl = stage === 'pending' ? WEBHOOK_ORDER_PENDING : WEBHOOK_ORDER_COMPLETED;
  if (!targetUrl) return { sent: false, reason: 'No webhook URL configured' };

  const isPending = stage === 'pending';
  const itemsText = (info.items || [])
    .map((it) => {
      return `• **${it.title}** (${it.variantLabel || 'Standard'}) ×${it.qty || 1}`;
    })
    .join('\n') || 'No items';

  const fields = [
    { name: 'Order ID', value: `\`#${info.orderId}\``, inline: true },
    { name: 'Status', value: isPending ? '⏳ Pending' : '✅ Completed', inline: true },
    { name: 'Payment Method', value: info.methodLabel || 'Card', inline: true },
    { name: 'Username', value: info.username || 'Guest', inline: true },
    { name: 'Email', value: info.email || '—', inline: true },
    { name: 'Account', value: info.userId ? `Registered (\`${info.userId.slice(0, 8)}...\`)` : 'Guest Checkout', inline: true },
    { name: 'Subtotal', value: `€${(info.subEur || 0).toFixed(2)}`, inline: true },
    { name: 'Discount / Coupon', value: info.discEur > 0 ? `-€${info.discEur.toFixed(2)}${info.coupon ? ` (\`${info.coupon}\`)` : ''}` : 'None', inline: true },
    { name: 'Total', value: `**€${(info.totalEur || 0).toFixed(2)}** (${info.totalFormatted || ''})`, inline: true },
    { name: 'Items in Order', value: itemsText.slice(0, 1020), inline: false },
    { name: 'Client IP', value: `\`${info.clientIp || '127.0.0.1'}\``, inline: true },
    ...(info.extraField ? [info.extraField] : []),
  ];

  const payload = {
    username: 'SlickCheats Orders',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: isPending ? `⏳ Pending Order #${info.orderId}` : `✅ Completed Order #${info.orderId}`,
        color: isPending ? 0xf59e0b : 0x34d399,
        fields,
        footer: { text: `SlickCheats Storefront · ${isPending ? 'Awaiting payment confirmation' : 'Payment confirmed & delivered'}` },
        timestamp: new Date().toISOString(),
      },
    ],
  };

  try {
    const resp = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      console.warn(`[Order Webhook ${stage}] HTTP ${resp.status}`);
    }
    return { sent: resp.ok, status: resp.status };
  } catch (err) {
    console.warn(`[Order Webhook ${stage}] Error:`, err.message);
    return { sent: false, error: err.message };
  }
}

async function sbAuth(endpoint, { method = 'GET', body, token, useSecret = false } = {}) {
  if (!SUPABASE_URL) throw new Error('Supabase not configured');
  const key = useSecret ? SUPABASE_SECRET_KEY : SUPABASE_PUB_KEY;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${token || key}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const resp = await fetch(`${SUPABASE_URL}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  return { ok: resp.ok, status: resp.status, data: json };
}

function setAuthCookies(res, accessToken, refreshToken, req = null) {
  const maxAge = 60 * 60 * 24 * 30;
  sec.appendCookie(res, sec.buildCookie('core_at', accessToken || '', { req, httpOnly: true, sameSite: 'Lax', maxAge: accessToken ? maxAge : 0 }));
  sec.appendCookie(res, sec.buildCookie('core_rt', refreshToken || '', { req, httpOnly: true, sameSite: 'Lax', maxAge: refreshToken ? maxAge : 0 }));
}


function formatUser(sbUser) {
  if (!sbUser) return null;
  const meta = sbUser.user_metadata || {};
  const fallbackName = (sbUser.email || 'user').split('@')[0];
  return {
    id: sbUser.id,
    email: sbUser.email,
    username: meta.username || fallbackName,
    role: 'USER',
    isBanned: false,
    banReason: '',
    balance: 0,
    created_at: sbUser.created_at,
    orders: [],
  };
}

async function sbRest(endpoint, { method = 'GET', token, body, prefer } = {}) {
  if (!SUPABASE_URL || !token) return { ok: false, status: 401, data: null };
  const headers = {
    apikey: SUPABASE_PUB_KEY,
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers['Prefer'] = prefer;
  const resp = await fetch(`${SUPABASE_URL}/rest/v1${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { ok: resp.ok, status: resp.status, data: json };
}

async function hydrateFromTables(user, token) {
  // Always read authoritative state from Supabase Postgres tables (profiles, orders, user_products).
  const fetchAll = () => Promise.all([
    sbRest(`/profiles?id=eq.${encodeURIComponent(user.id)}&select=*`, { token }),
    sbRest(`/orders?user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc&select=*`, { token }),
    sbRest(`/user_products?user_id=eq.${encodeURIComponent(user.id)}&order=purchased_at.desc&select=*`, { token }),
  ]);

  const [profR, ordR, prodR] = await fetchAll();

  if (profR.ok && Array.isArray(profR.data) && profR.data.length > 0) {
    const p = profR.data[0];
    if (p.username) user.username = p.username;
    if (p.balance !== null && p.balance !== undefined) user.balance = parseFloat(p.balance) || 0;
    if (['ADMIN', 'STAFF'].includes(p.role)) user.role = p.role;
    if (typeof p.is_banned === 'boolean') user.isBanned = p.is_banned;
    if (p.ban_reason) user.banReason = p.ban_reason;
    user.dbBacked = true;
  }

  if (ordR.ok && Array.isArray(ordR.data) && prodR.ok && Array.isArray(prodR.data)) {
    const byOrder = new Map();
    for (const pr of prodR.data) {
      const list = byOrder.get(pr.order_id) || [];
      list.push({
        title: pr.product_name,
        route: pr.product_route,
        variantLabel: pr.variant_label,
        qty: pr.quantity,
        key: pr.license_key,
        status: pr.status,
      });
      byOrder.set(pr.order_id, list);
    }
    if (ordR.data.length > 0 || user.dbBacked) {
      user.orders = ordR.data.map((o) => ({
        orderId: o.id,
        date: o.created_at ? new Date(o.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '',
        method: o.payment_method,
        total: fmt((parseFloat(o.total_eur) || 0) / CURRENCIES.EUR.rate, o.currency || 'EUR'),
        email: o.email,
        items: byOrder.get(o.id) || [],
      }));
      user.ownedProducts = prodR.data;
    }
  }
  return user;
}

async function getAuthUser(req, res) {
  const cookies = parseCookies(req);
  let at = cookies.core_at;
  const rt = cookies.core_rt;
  if (!at && !rt) return null;

  let sbUser = null;
  if (at) {
    const r = await sbAuth('/auth/v1/user', { token: at });
    if (r.ok && r.data && r.data.id) sbUser = r.data;
  }
  if (!sbUser && rt) {
    const ref = await sbAuth('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: { refresh_token: rt },
    });
    if (ref.ok && ref.data && ref.data.access_token && ref.data.user) {
      at = ref.data.access_token;
      setAuthCookies(res, ref.data.access_token, ref.data.refresh_token);
      sbUser = ref.data.user;
    }
  }
  if (!sbUser) return null;
  const user = formatUser(sbUser);
  user._token = at;
  return hydrateFromTables(user, at);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.webmanifest': 'application/manifest+json',
};

const CURRENCIES = {
  EUR: { symbol: '€', rate: 0.895, decimals: 2 },
  USD: { symbol: '$', rate: 1.0, decimals: 2 },
  GBP: { symbol: '£', rate: 0.77, decimals: 2 },
  PLN: { symbol: 'zł ', rate: 3.85, decimals: 2 },
  TRY: { symbol: '₺', rate: 34.2, decimals: 2 },
  BRL: { symbol: 'R$', rate: 5.75, decimals: 2 },
  RON: { symbol: 'lei ', rate: 4.45, decimals: 2 },
  CAD: { symbol: 'CA$', rate: 1.39, decimals: 2 },
  JPY: { symbol: '¥', rate: 153, decimals: 0 },
  KWD: { symbol: 'KD ', rate: 0.307, decimals: 2 },
};

const catalog = Object.create(null);
let uiV3;
let searchIndex;
let shellTop;
let shellBottom;
let catalogLoadedAt = 0;
let loadingCatalog;

async function refreshCatalog({ fresh = false } = {}) {
  if (!fresh && Date.now() - catalogLoadedAt < 5000) return;
  if (!loadingCatalog) {
    loadingCatalog = readShopCatalog(dbCtx.query).then((snapshot) => {
      for (const route of Object.keys(catalog)) delete catalog[route];
      Object.assign(catalog, snapshot.catalog);
      searchIndex = snapshot.index;
      uiV3 = createV3Renderer({ searchIndex, CURRENCIES, fmt, catalog });
      const base = uiV3.renderShell({ title: 'SlickCheats', bodyHtml: '<!--V3_SPLIT-->' });
      [shellTop, shellBottom] = base.split('<!--V3_SPLIT-->');
      catalogLoadedAt = Date.now();
    }).finally(() => { loadingCatalog = undefined; });
  }
  await loadingCatalog;
}

async function removePaidItemsFromCart(order) {
  if (!order.sessionId) return;
  const purchased = new Map(order.items.map(({ id, qty }) => [id, qty]));
  await orderStore.updateCart(order.sessionId, (items) => {
    for (let index = items.length - 1; index >= 0; index--) {
      const item = items[index];
      item.qty -= purchased.get(item.id) || 0;
      if (item.qty <= 0) items.splice(index, 1);
    }
  });
}

function parseCookies(req) {
  const out = Object.create(null);
  const raw = req.headers.cookie || '';
  raw.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      try {
        out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        // Ignore malformed cookie values without rejecting the whole request.
      }
    }
  });
  return out;
}

function getSession(req, res) {
  const cookies = parseCookies(req);
  let sid = cookies.hydro_sid;
  if (!sid || !/^[a-f0-9]{48}$/.test(sid)) {
    sid = sec.genSessionId();
    sec.appendCookie(res, sec.buildCookie('hydro_sid', sid, { req, httpOnly: true, sameSite: 'Lax', maxAge: 2592000 }));
  }
  const currency = (cookies.hydro_currency && CURRENCIES[cookies.hydro_currency]) ? cookies.hydro_currency : 'EUR';
  return { sid, currency };
}

function fmt(usdAmount, code = 'EUR') {
  const c = CURRENCIES[code] || CURRENCIES.EUR;
  const v = usdAmount * c.rate;
  const n = c.decimals === 0 ? Math.round(v).toLocaleString('en-US') : v.toFixed(c.decimals);
  return `${c.symbol}${n}`;
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Request payload too large.'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseFormBody(buf, contentType = '') {
  const fields = Object.create(null);
  const addField = (k, v) => {
    if (k.endsWith('[]')) {
      if (!fields[k]) fields[k] = [];
      fields[k].push(v);
    } else {
      fields[k] = v;
    }
  };
  if (contentType.includes('multipart/form-data')) {
    const m = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
    if (m) {
      const boundary = '--' + (m[1] || m[2]);
      const parts = buf.toString('latin1').split(boundary);
      for (const p of parts) {
        const sep = p.indexOf('\r\n\r\n');
        if (sep === -1) continue;
        const head = p.slice(0, sep);
        const val = p.slice(sep + 4).replace(/\r\n$/, '');
        const nm = head.match(/name="([^"]+)"/i);
        if (nm) addField(nm[1], Buffer.from(val, 'latin1').toString('utf8'));
      }
    }
  } else if (contentType.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(buf.toString('utf8'));
    for (const [k, v] of params.entries()) addField(k, v);
  } else {
    try {
      const obj = JSON.parse(buf.toString('utf8'));
      Object.entries(obj).forEach(([k, v]) => addField(k, v));
    } catch {}
  }
  return fields;
}

function renderCartDrawer(items, currency) {
  const totalCount = items.reduce((sum, it) => sum + it.qty, 0);
  const subtotalUsd = items.reduce((sum, it) => sum + it.unitUsd * it.qty, 0);
  const itemLabel = totalCount === 1 ? '1 item' : `${totalCount} items`;

  if (items.length === 0) {
    return `<div class="v3-cart-empty">
      <div class="v3-cart-empty-ico">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>
      </div>
      <h3>Your cart is empty.</h3>
      <p>Browse our Fortnite &amp; Rob Run catalog for instant automated delivery.</p>
      <a class="v3-btn v3-btn-glass" style="height:40px;padding:0 18px;margin-top:6px;" href="/store/">Browse Catalog →</a>
    </div>`;
  }

  const lines = items.map((it) => `
    <div class="v3-cart-item" data-line-id="${esc(it.id)}">
      ${it.image ? `<img class="v3-cart-thumb" src="${esc(it.image)}" alt="${esc(it.title)}"/>` : '<div class="v3-cart-thumb"></div>'}
      <div class="v3-cart-item-body">
        <div class="v3-cart-item-top">
          <a class="v3-cart-item-title" href="${esc(it.route)}">${esc(it.title)}</a>
          <strong class="v3-cart-item-price">${esc(fmt(it.unitUsd * it.qty, currency))}</strong>
        </div>
        <div class="v3-cart-item-meta">${esc(it.variantLabel)}</div>
        <div class="v3-cart-item-actions">
          <div class="v3-cart-stepper">
            <button type="button" data-qty="${esc(it.id)}" data-current="${it.qty}" data-delta="-1" aria-label="Decrease quantity">−</button>
            <output>${it.qty}</output>
            <button type="button" data-qty="${esc(it.id)}" data-current="${it.qty}" data-delta="1" aria-label="Increase quantity">+</button>
          </div>
          <button type="button" class="v3-cart-remove" data-qty="${esc(it.id)}" data-current="${it.qty}" data-delta="-${it.qty}">Remove</button>
        </div>
      </div>
    </div>`).join('');

  return `<div class="v3-cart-count-bar"><span>${itemLabel}</span><span style="color:#34d399;">Instant delivery</span></div>
    <div class="v3-cart-list">${lines}</div>
    <div class="v3-cart-summary">
      <div class="v3-cart-sum-row"><span>Delivery</span><span style="color:#34d399;font-weight:600;">Instant · Free</span></div>
      <div class="v3-cart-sum-row is-total"><span>Subtotal (${esc(currency)})</span><strong>${esc(fmt(subtotalUsd, currency))}</strong></div>
      <div class="v3-cart-crypto-note">● Automatic -5% off with Crypto at checkout</div>
    </div>`;
}

function renderCheckoutPage(items, currency, user = null) {
  const totalCount = items.reduce((s, i) => s + i.qty, 0);
  const subtotalUsd = items.reduce((s, i) => s + i.unitUsd * i.qty, 0);
  const itemsJson = esc(JSON.stringify(items));
  const userBalanceEur = user && typeof user.balance === 'number' ? user.balance : 0;
  const balDisplay = fmt(userBalanceEur / CURRENCIES.EUR.rate, currency);

  const itemsSectionHtml = items.length === 0
    ? `<div class="cs-empty">
         <div class="cs-empty-icon">
           <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/></svg>
         </div>
         <h3>Your cart is empty.</h3>
         <p>Pick a game or hardware bundle to start instant checkout.</p>
         <a href="/store/" class="cs-cta" style="max-width:240px;height:46px;text-decoration:none;margin:0 auto;">Browse all games →</a>
         <div class="cs-picks">
           ${Object.entries(catalog).slice(0, 3).map(([route, product]) => `
             <a class="cs-pick" href="${esc(route)}">
               <img src="${esc(product.image)}" alt="">
               <div><strong>${esc(product.title)}</strong></div>
             </a>`).join('')}
         </div>
       </div>`
    : `<div class="cs-items">
        ${items.map((it) => `
          <div class="cs-item" data-line-id="${esc(it.id)}">
            ${it.image ? `<img class="cs-item-thumb" src="${esc(it.image)}" alt="${esc(it.title)}">` : `<div class="cs-item-thumb"></div>`}
            <div>
              <a class="cs-item-name" href="${esc(it.route)}">${esc(it.title)}</a>
              <div class="cs-item-meta">
                <span>${esc(it.variantLabel)}</span>
                <span>·</span>
                <span class="cs-pill-undetected">Undetected</span>
              </div>
            </div>
            <div class="cs-item-right">
              <div class="cs-item-price">${esc(fmt(it.unitUsd * it.qty, currency))}</div>
              <div class="cs-item-controls">
                <div class="cs-stepper">
                  <button type="button" data-co-qty="${esc(it.id)}" data-delta="-1" aria-label="Decrease">−</button>
                  <output>${it.qty}</output>
                  <button type="button" data-co-qty="${esc(it.id)}" data-delta="1" aria-label="Increase">+</button>
                </div>
                <button type="button" class="cs-remove-btn" data-co-qty="${esc(it.id)}" data-delta="-${it.qty}">Remove</button>
              </div>
            </div>
          </div>`).join('')}
      </div>`;

  const mainHtml = `
    <link rel="stylesheet" href="/assets/checkout.css?v=coreblue17">
    <main class="cs-checkout" id="cs-checkout-app" data-currency="${esc(currency)}" data-items="${itemsJson}" data-auth="${user ? '1' : '0'}" data-balance-eur="${userBalanceEur.toFixed(2)}">
      <div class="cs-co-top">
        <div>
          <a class="cs-co-back" href="/store/">← Continue shopping</a>
          <h1 class="cs-co-title">Secure <span>checkout.</span></h1>
          <p class="cs-co-sub">Keys, downloads, and setup guides unlock automatically the second payment clears.</p>
        </div>
        <div class="cs-steps" aria-label="Checkout progress">
          <div class="cs-step is-done"><span class="cs-step-num">✓</span><span>Cart</span></div>
          <div class="cs-step is-active"><span class="cs-step-num">2</span><span>Payment</span></div>
          <div class="cs-step"><span class="cs-step-num">3</span><span>Instant key</span></div>
        </div>
      </div>

      <div class="cs-co-grid" id="cs-co-grid">
        <div class="cs-co-col">
          <!-- Cart items -->
          <section class="cs-card">
            <div class="cs-card-head">
              <h2 class="cs-card-title">Your items</h2>
              <span class="cs-card-badge" id="cs-item-count-badge">${totalCount} ${totalCount === 1 ? 'item' : 'items'}</span>
            </div>
            ${itemsSectionHtml}
          </section>

          <!-- Delivery details -->
          <section class="cs-card">
            <div class="cs-card-head">
              <h2 class="cs-card-title">Delivery details</h2>
              <span class="cs-card-badge is-green">Instant · &lt;10s</span>
            </div>
            <div class="cs-fields">
              <div class="cs-field">
                <label for="cs-email">Email address <small>Required</small></label>
                <div class="cs-input-wrap">
                  <span class="cs-input-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg></span>
                  <input class="cs-input" id="cs-email" type="email" placeholder="you@domain.com" autocomplete="email">
                  <span class="cs-input-suffix"><span class="cs-valid-check">✓</span></span>
                </div>
                <span class="cs-field-hint" id="cs-email-hint">Key &amp; setup guide will be sent here immediately.</span>
              </div>
              <div class="cs-field">
                <label for="cs-discord">Discord username <small>Optional</small></label>
                <div class="cs-input-wrap">
                  <span class="cs-input-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18.9 5.3A16 16 0 0 0 15 4l-.5 1a14 14 0 0 0-5 0L9 4a16 16 0 0 0-3.9 1.3C2.6 9 2 12.6 2.3 16.2a16 16 0 0 0 4.9 2.5l1-1.6a10 10 0 0 1-1.6-.8l.4-.3a11 11 0 0 0 10 0l.4.3a10 10 0 0 1-1.6.8l1 1.6a16 16 0 0 0 4.9-2.5c.4-4.1-.7-7.7-2.8-10.9Z"/><circle cx="9" cy="12" r="1.2" fill="currentColor"/><circle cx="15" cy="12" r="1.2" fill="currentColor"/></svg></span>
                  <input class="cs-input" id="cs-discord" type="text" placeholder="username">
                </div>
                <span class="cs-field-hint">Auto-syncs customer role &amp; priority support.</span>
              </div>
            </div>
          </section>

          <!-- Payment method (Card, Crypto & Account Balance) -->
          <section class="cs-card">
            <div class="cs-card-head">
              <h2 class="cs-card-title">Payment method</h2>
              <span class="cs-card-badge">256-bit SSL</span>
            </div>
            <div class="cs-pay-grid">
              <label class="cs-pay-opt" data-method="card">
                <input type="radio" name="pay_method" value="card">
                <div class="cs-pay-opt-top">
                  <span class="cs-pay-radio"></span>
                  <span class="cs-pay-tag" style="background:rgba(59,130,246,.16);color:#93c5fd;border-color:rgba(59,130,246,.34);">Instant · Stripe</span>
                </div>
                <div class="cs-pay-info">
                  <strong>Credit / Debit Card</strong>
                  <span>Visa · Mastercard · Apple / Google Pay</span>
                </div>
              </label>

              <label class="cs-pay-opt is-selected" data-method="crypto">
                <input type="radio" name="pay_method" value="crypto" checked>
                <div class="cs-pay-opt-top">
                  <span class="cs-pay-radio"></span>
                  <span class="cs-pay-tag is-green">-5% off</span>
                </div>
                <div class="cs-pay-info">
                  <strong>Cryptocurrency</strong>
                  <span>LTC · SOL · USDT · ETH · BTC</span>
                </div>
              </label>

              <label class="cs-pay-opt" data-method="balance">
                <input type="radio" name="pay_method" value="balance">
                <div class="cs-pay-opt-top">
                  <span class="cs-pay-radio"></span>
                  <span class="cs-pay-tag" id="cs-pay-bal-badge">${user ? esc(balDisplay) : 'Sign in'}</span>
                </div>
                <div class="cs-pay-info">
                  <strong>Account Balance</strong>
                  <span>${user ? 'Instant 1-click pay' : 'SlickCheats wallet'}</span>
                </div>
              </label>
            </div>

            <!-- Card sub-panel (Under Maintenance) -->
            <div class="cs-pay-panel" id="cs-panel-card" hidden>
              <p class="cs-pay-note">Pay securely via <strong style="color:#93c5fd;">Stripe Checkout</strong> with <strong>Visa, Mastercard, Apple Pay, or Google Pay</strong> (3D-Secure protected). You will be redirected right back to your invoice with your keys unlocked automatically.</p>
            </div>

            <!-- Crypto sub-panel -->
            <div class="cs-pay-panel" id="cs-panel-crypto">
              <div class="cs-coin-row">
                <button type="button" class="cs-coin-btn is-active" data-coin="LTC">
                  <span class="cs-coin-ico" style="background:rgba(52,93,157,.22);border:1px solid rgba(106,168,255,.35);">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M10.2 4.5h3.5l-1.9 7.1 2.7-.9-.6 2.3-2.7.9-1 3.7h7.3l-.7 2.4H6.5l1.5-5.5-2.1.7.6-2.3 2.1-.7 1.6-7.7Z" fill="#7cc2ff"/></svg>
                  </span>
                  <span class="cs-coin-sym">LTC</span>
                  <span class="cs-coin-sub">Litecoin</span>
                </button>
                <button type="button" class="cs-coin-btn" data-coin="SOL">
                  <span class="cs-coin-ico" style="background:rgba(153,69,255,.18);border:1px solid rgba(20,241,149,.35);">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="csSolG" x1="0" y1="0" x2="24" y2="24"><stop stop-color="#00FFA3"/><stop offset="1" stop-color="#DC1FFF"/></linearGradient></defs><path d="M5.5 7.5 7.7 5.3h11.8l-2.2 2.2H5.5Zm0 5.6 2.2-2.2h11.8l-2.2 2.2H5.5Zm14 3.4-2.2 2.2H5.5l2.2-2.2h11.8Z" fill="url(#csSolG)"/></svg>
                  </span>
                  <span class="cs-coin-sym">SOL</span>
                  <span class="cs-coin-sub">Solana</span>
                </button>
                <button type="button" class="cs-coin-btn" data-coin="USDT">
                  <span class="cs-coin-ico" style="background:rgba(38,161,123,.2);border:1px solid rgba(38,161,123,.45);">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M5.5 5.5h13v2.7h-5v2.3c3.4.2 6 .9 6 1.8s-2.6 1.6-6 1.8v4.9h-3v-4.9c-3.4-.2-6-.9-6-1.8s2.6-1.6 6-1.8V8.2h-5V5.5Zm6.5 7.4c2.8 0 4.8-.4 4.8-.9s-2-.9-4.8-.9-4.8.4-4.8.9 2 .9 4.8.9Z" fill="#34d399"/></svg>
                  </span>
                  <span class="cs-coin-sym">USDT</span>
                  <span class="cs-coin-sub">ERC-20</span>
                </button>
                <button type="button" class="cs-coin-btn" data-coin="ETH">
                  <span class="cs-coin-ico" style="background:rgba(98,126,234,.2);border:1px solid rgba(139,164,255,.4);">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 3 6.5 12.2 12 15.4l5.5-3.2L12 3Z" fill="#8ba4ff"/><path d="M6.5 13.6 12 21l5.5-7.4L12 16.8l-5.5-3.2Z" fill="#627eea"/></svg>
                  </span>
                  <span class="cs-coin-sym">ETH</span>
                  <span class="cs-coin-sub">Ethereum</span>
                </button>
                <button type="button" class="cs-coin-btn" data-coin="BTC">
                  <span class="cs-coin-ico" style="background:rgba(247,147,26,.18);border:1px solid rgba(247,147,26,.42);">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M13.8 11.4c1.3-.4 2.1-1.3 2.1-2.6 0-1.9-1.4-2.9-3.5-3.1V3.8h-1.6v1.8H9.5V3.8H7.9v1.9H6v1.7h1.4c.5 0 .7.2.7.7v7.8c0 .4-.2.6-.7.6H6v1.8h1.9v1.9h1.6v-1.9h1.3v1.9h1.6v-1.9c2.5-.2 4.1-1.3 4.1-3.4 0-1.6-.9-2.8-2.7-3.5Zm-4-4h1.9c1.2 0 1.9.5 1.9 1.5s-.7 1.6-1.9 1.6H9.8V7.4Zm2.2 9.2H9.8v-3.5H12c1.4 0 2.3.6 2.3 1.8 0 1.1-.8 1.7-2.3 1.7Z" fill="#f7931a"/></svg>
                  </span>
                  <span class="cs-coin-sym">BTC</span>
                  <span class="cs-coin-sub">Bitcoin</span>
                </button>
              </div>
              <p class="cs-pay-note">Automatic <strong style="color:#34d399;">5% crypto discount</strong> applied. Click <strong>Pay</strong> to lock your live rate &amp; open your custom invoice link (valid for <strong>1 hour</strong>). Keys unlock automatically on confirmation.</p>
            </div>

            <!-- Account Balance sub-panel -->
            <div class="cs-pay-panel" id="cs-panel-balance" hidden>
              <div class="cs-bal-summary-box" id="cs-bal-panel-body"></div>
            </div>
          </section>
        </div>

        <!-- Sticky Summary Sidebar -->
        <aside class="cs-card is-summary">
          <div class="cs-card-head">
            <h2 class="cs-card-title">Order summary</h2>
            <span class="cs-card-badge">${esc(currency)}</span>
          </div>

          <div class="cs-promo-row">
            <input class="cs-input" id="cs-promo-input" type="text" placeholder="Promo code (e.g. CORE10)">
            <button type="button" class="cs-promo-btn" id="cs-promo-btn">Apply</button>
          </div>
          <div class="cs-promo-msg" id="cs-promo-msg"></div>

          <div class="cs-totals">
            <div class="cs-row"><span>Subtotal</span><span id="cs-subtotal">${esc(fmt(subtotalUsd, currency))}</span></div>
            <div class="cs-row is-discount" id="cs-discount-row" hidden><span id="cs-discount-label">Discount</span><span id="cs-discount-val">-€0.00</span></div>
            <div class="cs-row"><span>Delivery</span><span style="color:#34d399;font-weight:600;">Instant · Free</span></div>
            <div class="cs-row is-total"><span>Total (${esc(currency)})</span><strong id="cs-total">${esc(fmt(subtotalUsd, currency))}</strong></div>
          </div>

          <label class="cs-agree">
            <input type="checkbox" id="cs-agree" checked>
            <span>I agree to the <a href="/agreements/terms-of-service/">Terms of service</a> and <a href="/agreements/refund-policy/">Refund policy</a>.</span>
          </label>

          <button type="button" class="cs-cta" id="cs-pay-btn" ${items.length === 0 ? 'disabled' : ''}>
            <span class="cs-cta-label">${items.length ? `Pay ${esc(fmt(subtotalUsd, currency))} — Instant delivery` : 'Add an item to checkout'}</span>
            <span>→</span>
          </button>

          <div class="cs-trust-row">
            <div class="cs-trust-pill">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              <span>Encrypted checkout</span>
            </div>
            <div class="cs-trust-pill">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
              <span>Automated key vault</span>
            </div>
          </div>

          <div class="cs-review-mini">
            <div class="cs-review-mini-stars">★★★★★ 5.0 · 253 verified reviews</div>
            <p>"+rep instant delivery everything went perfectly, key was in my account in seconds"</p>
            <small>f.2.g · Verified buyer</small>
          </div>
        </aside>
      </div>
    </main>
    <script src="/assets/checkout.js?v=coreblue21" defer></script>`;

  return shellTop.replace(/<title>.*?<\/title>/i, '<title>Checkout - SlickCheats</title>') + mainHtml + shellBottom;
}

async function renderAccountPage(user, initialTab = 'orders', currency = 'EUR') {
  const orders = user.orders || [];
  const totalKeys = orders.reduce((s, o) => s + (o.items ? o.items.length : 0), 0);
  const balanceEur = typeof user.balance === 'number' ? user.balance : 0;
  const balDisplay = fmt(balanceEur / CURRENCIES.EUR.rate, currency);
  const initial = (user.username || 'C')[0].toUpperCase();
  const joined = user.created_at
    ? new Date(user.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : 'Nov 2026';

  const storeOrders = await orderStore.listOrdersForUser(user.id);
  const mergedOrderMap = new Map();
  for (const so of storeOrders) {
    mergedOrderMap.set(so.orderId, {
      orderId: so.orderId,
      invoiceNumber: so.invoiceNumber,
      status: so.status,
      expiresAt: so.expiresAt,
      date: new Date(so.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      method: so.paymentMethodLabel || so.paymentMethod,
      total: fmt((Number(so.totalEur) || 0) / CURRENCIES.EUR.rate, so.currency || currency),
      invoiceUrl: '/invoice/' + encodeURIComponent(so.orderId),
      invoicePdfUrl: '/api/orders/' + encodeURIComponent(so.orderId) + '/invoice.pdf',
      items: so.status === 'paid' ? (so.deliveredItems || []) : (so.items || []),
    });
  }
  for (const o of orders) {
    if (!mergedOrderMap.has(o.orderId)) {
      mergedOrderMap.set(o.orderId, { ...o, status: 'paid' });
    }
  }
  const allOrders = Array.from(mergedOrderMap.values());

  const statusPill = (st) => {
    const low = String(st || 'paid').toLowerCase();
    if (low === 'paid') return '<span class="cs-pill-undetected">Paid</span>';
    if (low === 'pending') return '<span style="padding:3px 10px;border-radius:999px;background:rgba(245,158,11,.15);border:1px solid rgba(245,158,11,.35);color:#fbbf24;font-size:11.5px;font-weight:700;">Pending Payment</span>';
    if (low === 'expired') return '<span style="padding:3px 10px;border-radius:999px;background:rgba(239,68,68,.14);border:1px solid rgba(239,68,68,.3);color:#f87171;font-size:11.5px;font-weight:700;">Expired</span>';
    if (low === 'late_payment_review') return '<span style="padding:3px 10px;border-radius:999px;background:rgba(77,163,255,.16);border:1px solid rgba(77,163,255,.35);color:#7cc2ff;font-size:11.5px;font-weight:700;">Admin Review</span>';
    return '<span style="padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.08);color:#9ca3af;font-size:11.5px;font-weight:700;text-transform:capitalize;">' + esc(low) + '</span>';
  };

  const ordersListHtml = allOrders.length === 0
    ? `<div class="cs-acc-empty-box">You have not placed any orders yet. <a href="/store/">Browse the store →</a></div>`
    : `<div class="cs-key-list">
        ${allOrders.map((o) => {
          const st = String(o.status || 'paid').toLowerCase();
          const remMins = st === 'pending' && o.expiresAt ? Math.max(0, Math.ceil((o.expiresAt - Date.now()) / 60000)) : 0;
          return `
          <div class="cs-key-card">
            <div class="cs-key-head" style="flex-wrap:wrap;gap:10px;">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <strong>Order #${esc(o.orderId)}</strong>
                ${statusPill(st)}
                ${st === 'pending' && remMins > 0 ? `<span style="font-size:12px;color:#fbbf24;font-weight:600;">· Expires in ${remMins}m</span>` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span>${esc(o.date || '')} · ${esc(o.method || 'Crypto')} · <strong>${esc(o.total || '')}</strong></span>
                ${st === 'pending' && o.invoiceUrl ? `<a href="${esc(o.invoiceUrl)}" class="cs-cta" style="width:auto;height:34px;padding:0 14px;font-size:12.5px;text-decoration:none;display:inline-flex;align-items:center;">Pay now →</a>` : ''}
                ${o.invoiceUrl && st !== 'pending' ? `<a href="${esc(o.invoiceUrl)}" class="cs-btn-ghost" style="height:32px;padding:0 12px;font-size:12px;">Invoice</a>` : ''}
                ${o.invoicePdfUrl ? `<a href="${esc(o.invoicePdfUrl)}" target="_blank" rel="noopener" class="cs-btn-ghost" style="height:32px;padding:0 12px;font-size:12px;">PDF</a>` : ''}
              </div>
            </div>
            ${(o.items || []).map((it) => `
              <div style="margin-top:10px;">
                <div style="display:flex;justify-content:space-between;font-size:13px;color:#cfd3dc;margin-bottom:6px;">
                  <span><strong>${esc(it.title)}</strong> · ${esc(it.variantLabel || 'Standard')} (×${it.qty || 1})</span>
                  ${st === 'paid' ? '<span class="cs-pill-undetected">Delivered</span>' : '<span style="color:#8a8a91;font-size:12px;">Awaiting payment</span>'}
                </div>
                ${st === 'paid' && it.key ? `
                  <div class="cs-key-box">
                    <code>${esc(it.key)}</code>
                    <button type="button" class="cs-copy-btn" data-copy-key="${esc(it.key)}">Copy key</button>
                  </div>` : ''}
              </div>
            `).join('')}
          </div>`;
        }).join('')}
      </div>`;

  const keysFlat = orders.flatMap((o) => (o.items || []).map((it) => ({ ...it, orderId: o.orderId, date: o.date })));
  const keysListHtml = keysFlat.length === 0
    ? `<div class="cs-acc-empty-box">No active license keys yet. <a href="/store/">Browse the store →</a></div>`
    : `<div class="cs-key-list">
        ${keysFlat.map((it) => `
          <div class="cs-key-card">
            <div class="cs-key-head">
              <strong>${esc(it.title)} <span style="color:#8a8a91;font-weight:500;">· ${esc(it.variantLabel)}</span></strong>
              <span class="cs-pill-undetected">Active</span>
            </div>
            <div class="cs-key-box">
              <code>${esc(it.key)}</code>
              <button type="button" class="cs-copy-btn" data-copy-key="${esc(it.key)}">Copy key</button>
            </div>
          </div>
        `).join('')}
      </div>`;

  const TABS = [
    { id: 'overview', label: 'Overview', icon: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>' },
    { id: 'orders', label: 'Orders', icon: '<path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3Z"/><path d="M9 8h6M9 12h4"/>' },
    { id: 'keys', label: 'License keys', icon: '<circle cx="15" cy="9" r="4"/><path d="M12.2 11.8 4 20h3v-2h2v-2h2l1.2-1.2"/>' },
    { id: 'guides', label: 'Guides', icon: '<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v17H4.5A2.5 2.5 0 0 0 2 22.5V5.5Z"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v17h7.5a2.5 2.5 0 0 1 2.5 2.5V5.5Z"/>' },
    { id: 'support', label: 'Support tickets', icon: '<path d="M21 12a8.5 8.5 0 0 1-12.4 7.5L3 21l1.5-5.6A8.5 8.5 0 1 1 21 12Z"/><path d="M8 10h8M8 14h5"/>' },
    { id: 'notifications', label: 'Notifications', icon: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>' },
    { id: 'settings', label: 'Settings', icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>' },
  ];

  const validTab = TABS.some((t) => t.id === initialTab) ? initialTab : 'orders';

  const footerStart = shellBottom.indexOf('<footer');
  const tailScripts = footerStart !== -1 ? shellBottom.slice(shellBottom.indexOf('</footer>') + 9) : shellBottom;

  const mainHtml = `
    <link rel="stylesheet" href="/assets/checkout.css?v=coreblue13">
    <link rel="stylesheet" href="/assets/account.css?v=coreblue13">
    <main class="cs-acc-page" data-currency="${esc(currency)}">
      <!-- 1:1 Hero Account Card -->
      <section class="cs-acc-hero">
        <div class="cs-acc-head-row">
          <div class="cs-acc-identity">
            <div class="cs-acc-avatar">${esc(initial)}</div>
            <div>
              <h2 id="cs-acc-username">${esc(user.username)}</h2>
              <p>Your account</p>
            </div>
          </div>

          <div class="cs-acc-actions">
            <div class="cs-acc-bal-pill">
              <div class="cs-acc-bal-meta">
                <small>Balance</small>
                <strong id="cs-acc-bal-val">${esc(balDisplay)}</strong>
              </div>
              <button type="button" class="cs-acc-bal-add" id="cs-open-topup" aria-label="Add funds">+</button>
            </div>

            <a class="cs-acc-pill-btn" href="https://discord.gg/slickcheats" target="_blank" rel="noopener">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M19.27 5.33C17.94 4.71 16.5 4.26 15 4a.09.09 0 0 0-.07.03c-.18.33-.39.76-.53 1.09a16.09 16.09 0 0 0-4.8 0c-.14-.34-.35-.76-.54-1.09-.01-.02-.04-.03-.07-.03-1.5.26-2.93.71-4.27 1.33-.01 0-.02.01-.03.02-2.72 4.07-3.47 8.03-3.1 11.95 0 .02.01.04.03.05 1.8 1.32 3.53 2.12 5.24 2.65.03.01.06 0 .07-.02.4-.55.76-1.13 1.07-1.74.02-.04 0-.08-.04-.09-.57-.22-1.11-.48-1.64-.78-.04-.02-.04-.08-.01-.11.11-.08.22-.17.33-.25.02-.02.05-.02.07-.01 3.44 1.57 7.15 1.57 10.55 0 .02-.01.05-.01.07.01.11.09.22.17.33.26.04.03.04.09-.01.11-.52.31-1.07.56-1.64.78-.04.01-.05.06-.04.09.32.61.68 1.19 1.07 1.74.03.02.06.03.09.02 1.72-.53 3.45-1.33 5.25-2.65.02-.01.03-.03.03-.05.44-4.53-.73-8.46-3.1-11.95-.01-.01-.02-.02-.04-.02ZM8.52 14.91c-1.03 0-1.89-.95-1.89-2.12s.84-2.12 1.89-2.12c1.06 0 1.9.96 1.89 2.12 0 1.17-.84 2.12-1.89 2.12Zm6.97 0c-1.03 0-1.89-.95-1.89-2.12s.84-2.12 1.89-2.12c1.06 0 1.9.96 1.89 2.12 0 1.17-.83 2.12-1.89 2.12Z"/></svg>
              <span>Join our Discord</span>
            </a>

            <button type="button" class="cs-acc-pill-btn is-danger" id="cs-logout-btn">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>
              <span>Sign out</span>
            </button>
          </div>
        </div>

        <nav class="cs-acc-tabs" aria-label="Account sections">
          ${TABS.map((t) => `
            <button type="button" class="cs-acc-tab ${t.id === validTab ? 'is-active' : ''}" data-acc-tab="${t.id}">
              <svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg>
              <span>${t.label}</span>
            </button>
          `).join('')}
        </nav>
      </section>

      <!-- Overview Tab -->
      <section class="cs-acc-section" data-acc-panel="overview" ${validTab === 'overview' ? '' : 'hidden'}>
        <h1 class="cs-acc-section-title">Overview</h1>
        <p class="cs-acc-section-sub">Your balance, orders and active keys at a glance.</p>
        <div class="cs-acc-stats">
          <div class="cs-acc-stat"><small>Balance</small><strong class="is-blue" id="cs-stat-bal">${esc(balDisplay)}</strong></div>
          <div class="cs-acc-stat"><small>Total orders</small><strong>${orders.length}</strong></div>
          <div class="cs-acc-stat"><small>Active keys</small><strong class="is-blue">${totalKeys}</strong></div>
          <div class="cs-acc-stat"><small>Member since</small><strong>${esc(joined)}</strong></div>
        </div>
        ${ordersListHtml}
      </section>

      <!-- Orders Tab -->
      <section class="cs-acc-section" data-acc-panel="orders" ${validTab === 'orders' ? '' : 'hidden'}>
        <h1 class="cs-acc-section-title">Your orders</h1>
        <p class="cs-acc-section-sub">Track hardware and manage your purchases.</p>
        ${ordersListHtml}
      </section>

      <!-- License Keys Tab -->
      <section class="cs-acc-section" data-acc-panel="keys" ${validTab === 'keys' ? '' : 'hidden'}>
        <h1 class="cs-acc-section-title">License keys</h1>
        <p class="cs-acc-section-sub">Copy your active keys and launch in seconds.</p>
        ${keysListHtml}
      </section>

      <!-- Guides Tab -->
      <section class="cs-acc-section" data-acc-panel="guides" ${validTab === 'guides' ? '' : 'hidden'}>
        <h1 class="cs-acc-section-title">Setup guides</h1>
        <p class="cs-acc-section-sub">Step-by-step instructions written by our team.</p>
        <div class="cs-card" style="display:grid;gap:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0;border-bottom:1px solid rgba(255,255,255,.06);">
            <div><strong style="color:#f4f3ef;">1. Disable overlays &amp; antivirus</strong><div style="color:#8a8a91;font-size:13px;">Turn off Discord overlay, GeForce Experience, and Windows real-time protection before launching.</div></div>
            <span class="cs-card-badge">Step 01</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0;border-bottom:1px solid rgba(255,255,255,.06);">
            <div><strong style="color:#f4f3ef;">2. Run loader as Administrator</strong><div style="color:#8a8a91;font-size:13px;">Paste your license key from the License keys tab and wait until the loader says Ready.</div></div>
            <span class="cs-card-badge">Step 02</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0;">
            <div><strong style="color:#f4f3ef;">3. Check live status before every session</strong><div style="color:#8a8a91;font-size:13px;">Always verify your title shows Undetected on the status page after game patches.</div></div>
            <a href="/status/" class="cs-btn-ghost">Open status →</a>
          </div>
        </div>
      </section>

      <!-- Support Tickets Tab (Live Supabase Tickets) -->
      <section class="cs-acc-section" data-acc-panel="support" ${validTab === 'support' ? '' : 'hidden'}>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:6px;">
          <div>
            <h1 class="cs-acc-section-title" style="margin-bottom:4px;">Support tickets</h1>
            <p class="cs-acc-section-sub" style="margin:0;">Private tickets synced with SlickCheats Support — typical reply under 5 minutes.</p>
          </div>
          <button type="button" class="cs-cta" style="width:auto;padding:0 18px;height:42px;font-size:13.5px;" onclick="window.CoreSupportWidget && window.CoreSupportWidget.openNew()">+ Open a ticket</button>
        </div>
        <div id="cs-acc-tickets-host" style="margin-top:18px;">
          <div class="cs-acc-empty-box">Loading your tickets...</div>
        </div>
      </section>
      <script>
        (async () => {
          const host = document.getElementById('cs-acc-tickets-host');
          if (!host) return;
          try {
            const r = await fetch('/api/tickets', { credentials: 'same-origin' });
            const d = await r.json();
            const list = (d && d.ok && Array.isArray(d.tickets)) ? d.tickets : [];
            if (!list.length) {
              host.innerHTML = '<div class="cs-acc-empty-box">No tickets yet. <a href="javascript:void(0)" onclick="window.CoreSupportWidget && window.CoreSupportWidget.openNew()">Open a ticket →</a></div>';
              return;
            }
            const escT = (s) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
            host.innerHTML = '<div class="cs-key-list">' + list.map((t) =>
              '<div class="cs-key-card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;cursor:pointer;" data-acc-open-tkt="' + escT(t.id) + '">' +
                '<div>' +
                  '<div style="display:flex;align-items:center;gap:8px;"><strong>' + escT(t.subject) + '</strong><span class="cs-card-badge">' + escT(t.status) + '</span></div>' +
                  '<div style="color:#8a8a91;font-size:12.5px;margin-top:4px;">' + escT(t.ticket_number || '') + ' · ' + escT(t.category) + ' · ' + escT(t.last_message_preview || '') + '</div>' +
                '</div>' +
                '<button type="button" class="cs-btn-ghost">Open chat →</button>' +
              '</div>'
            ).join('') + '</div>';
            host.querySelectorAll('[data-acc-open-tkt]').forEach((el) => {
              el.addEventListener('click', () => window.CoreSupportWidget && window.CoreSupportWidget.openTicket(el.getAttribute('data-acc-open-tkt')));
            });
          } catch {
            host.innerHTML = '<div class="cs-acc-empty-box">Could not load tickets. <a href="javascript:void(0)" onclick="window.CoreSupportWidget && window.CoreSupportWidget.open()">Open support widget →</a></div>';
          }
        })();
      </script>

      <!-- Notifications Tab -->
      <section class="cs-acc-section" data-acc-panel="notifications" ${validTab === 'notifications' ? '' : 'hidden'}>
        <h1 class="cs-acc-section-title">Notifications</h1>
        <p class="cs-acc-section-sub">Order deliveries and status updates for your account.</p>
        ${orders.length
          ? `<div class="cs-key-list">${orders.map((o) => `<div class="cs-key-card"><strong>Order #${esc(o.orderId)} delivered</strong><div style="color:#8a8a91;font-size:13px;margin-top:4px;">Your keys are ready in License keys · ${esc(o.date || '')}</div></div>`).join('')}</div>`
          : `<div class="cs-acc-empty-box">You're all caught up — no new notifications.</div>`}
      </section>

      <!-- Settings Tab -->
      <section class="cs-acc-section" data-acc-panel="settings" ${validTab === 'settings' ? '' : 'hidden'}>
        <h1 class="cs-acc-section-title">Account settings</h1>
        <p class="cs-acc-section-sub">Update your display name or password synced directly with Supabase.</p>
        <div class="cs-card" style="max-width:620px;">
          <form id="cs-settings-form" style="display:flex;flex-direction:column;gap:16px;">
            <div class="cs-field">
              <label for="cs-set-name">Display name</label>
              <input class="cs-input" id="cs-set-name" type="text" value="${esc(user.username)}" required>
            </div>
            <div class="cs-field">
              <label for="cs-set-email">Email address</label>
              <input class="cs-input" id="cs-set-email" type="email" value="${esc(user.email)}" disabled style="opacity:.6;">
            </div>
            <div class="cs-field">
              <label for="cs-set-pass">New password <small>Leave blank to keep current</small></label>
              <input class="cs-input" id="cs-set-pass" type="password" placeholder="At least 6 characters" minlength="6">
            </div>
            <div id="cs-set-msg" style="font-size:13px;min-height:18px;"></div>
            <button type="submit" class="cs-cta" style="max-width:220px;height:46px;">Save changes →</button>
          </form>
        </div>
      </section>

      <!-- Minimal Account Footer (matching Hydro screenshot) -->
      <footer class="cs-acc-minifoot">
        <span>© 2026 SlickCheats.</span>
        <nav>
          <a href="/support/">Support</a>
          <a href="/agreements/privacy-policy/">Privacy policy</a>
          <a href="/agreements/terms-of-service/">Terms of service</a>
        </nav>
      </footer>

      <!-- Add Funds Modal -->
      <div class="cs-modal-backdrop" id="cs-topup-modal">
        <div class="cs-modal-card">
          <h3>Add funds</h3>
          <p>Top up your SlickCheats balance for 1-click instant checkout.</p>
          <div class="cs-topup-grid">
            <button type="button" class="cs-topup-amt is-active" data-amt="10">€10</button>
            <button type="button" class="cs-topup-amt" data-amt="25">€25</button>
            <button type="button" class="cs-topup-amt" data-amt="50">€50</button>
            <button type="button" class="cs-topup-amt" data-amt="100">€100</button>
          </div>
          <div style="display:flex;gap:10px;">
            <button type="button" class="cs-btn-ghost" id="cs-close-topup" style="flex:1;justify-content:center;cursor:pointer;">Cancel</button>
            <button type="button" class="cs-cta" id="cs-confirm-topup" style="flex:1.6;height:46px;">Add €10 →</button>
          </div>
        </div>
      </div>

      <script>
        // Tab switching
        const tabs = document.querySelectorAll('[data-acc-tab]');
        const panels = document.querySelectorAll('[data-acc-panel]');
        const activateTab = (id) => {
          tabs.forEach(t => t.classList.toggle('is-active', t.getAttribute('data-acc-tab') === id));
          panels.forEach(p => { p.hidden = p.getAttribute('data-acc-panel') !== id; });
          const u = new URL(window.location.href);
          u.searchParams.set('tab', id);
          window.history.replaceState({}, '', u.toString());
        };
        tabs.forEach(t => t.addEventListener('click', () => activateTab(t.getAttribute('data-acc-tab'))));

        // Copy keys
        document.addEventListener('click', (e) => {
          const cp = e.target.closest('[data-copy-key]');
          if (cp) {
            navigator.clipboard?.writeText(cp.getAttribute('data-copy-key')).catch(() => {});
            cp.textContent = 'Copied!';
            setTimeout(() => { cp.textContent = 'Copy key'; }, 1500);
          }
        });

        // Sign out
        const outBtn = document.getElementById('cs-logout-btn');
        if (outBtn) outBtn.addEventListener('click', async () => {
          outBtn.disabled = true;
          await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
          window.location.href = '/';
        });

        // Add funds modal
        const modal = document.getElementById('cs-topup-modal');
        const openBtn = document.getElementById('cs-open-topup');
        const closeBtn = document.getElementById('cs-close-topup');
        const confirmBtn = document.getElementById('cs-confirm-topup');
        let chosenAmt = 10;
        if (new URLSearchParams(window.location.search).get('topup') === '1') modal.classList.add('is-open');
        openBtn?.addEventListener('click', () => modal.classList.add('is-open'));
        closeBtn?.addEventListener('click', () => modal.classList.remove('is-open'));
        modal?.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('is-open'); });
        document.querySelectorAll('.cs-topup-amt').forEach(b => {
          b.addEventListener('click', () => {
            chosenAmt = parseFloat(b.getAttribute('data-amt')) || 10;
            document.querySelectorAll('.cs-topup-amt').forEach(x => x.classList.toggle('is-active', x === b));
            confirmBtn.textContent = 'Add €' + chosenAmt + ' →';
          });
        });
        confirmBtn?.addEventListener('click', async () => {
          confirmBtn.disabled = true;
          confirmBtn.textContent = 'Adding...';
          const r = await fetch('/api/account/topup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ amount: chosenAmt }),
          });
          const d = await r.json();
          if (d.ok) window.location.href = '/account/?tab=' + (new URLSearchParams(window.location.search).get('tab') || 'orders');
          else { confirmBtn.disabled = false; confirmBtn.textContent = 'Add €' + chosenAmt + ' →'; }
        });

        // Settings update -> Supabase
        const setForm = document.getElementById('cs-settings-form');
        const setMsg = document.getElementById('cs-set-msg');
        setForm?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const username = document.getElementById('cs-set-name').value.trim();
          const password = document.getElementById('cs-set-pass').value;
          setMsg.style.color = '#8a8a91';
          setMsg.textContent = 'Saving...';
          const r = await fetch('/api/account/update', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ username, password }),
          });
          const d = await r.json();
          if (d.ok) {
            setMsg.style.color = '#34d399';
            setMsg.textContent = 'Saved to your SlickCheats account.';
            document.getElementById('cs-acc-username').textContent = username;
            document.getElementById('cs-set-pass').value = '';
          } else {
            setMsg.style.color = '#e8563d';
            setMsg.textContent = d.error || 'Update failed.';
          }
        });
      </script>
    </main>`;

  return shellTop.replace(/<title>.*?<\/title>/i, '<title>Your account - SlickCheats</title>') + mainHtml + tailScripts;
}


async function renderInvoicePage(ord, currency) {
  const totalFormatted = fmt((Number(ord.totalEur) || 0) / CURRENCIES.EUR.rate, ord.currency || currency || 'EUR');
  const st = String(ord.status || 'pending').toLowerCase();
  const cMeta = ord.crypto || null;
  const qrData = cMeta
    ? (cMeta.coin === 'USDT' ? cMeta.address : `${cMeta.uriPrefix}:${cMeta.address}?amount=${cMeta.expectedAmount}`)
    : '';
  const qrUrl = qrData
    ? `https://api.qrserver.com/v1/create-qr-code/?size=210x210&bgcolor=0d1017&color=f4f5f8&data=${encodeURIComponent(qrData)}`
    : '';
  const loaderFiles = st === 'paid' ? await listLoaderFiles() : [];
  const downloads = st === 'paid'
    ? loaderFiles.map((fname) => ({
        filename: fname,
        url: `/api/downloads/${sec.signDownloadToken({
          orderId: ord.orderId,
          userId: ord.userId || ord.sessionId || '',
          file: fname,
          expMs: Date.now() + 15 * 60 * 1000,
        })}`,
      }))
    : [];

  const footerStart = shellBottom.indexOf('<footer');
  const tailScripts = footerStart !== -1 ? shellBottom.slice(shellBottom.indexOf('</footer>') + 9) : shellBottom;

  const bodyHtml = st === 'paid'
    ? `
      <section class="cs-success">
        <div class="cs-success-badge">● Payment confirmed (${esc(ord.paymentMethodLabel)}) · Order #${esc(ord.orderId)}</div>
        <h2>Delivered. You're ready to launch.</h2>
        <p class="cs-success-sub">Invoice <strong>${esc(ord.invoiceNumber)}</strong> is paid. Your license keys are saved to your account and sent to <strong style="color:#f4f3ef;">${esc(ord.email)}</strong>.</p>
        <div class="cs-key-list">
          ${(ord.deliveredItems || []).map((it) => `
            <div class="cs-key-card">
              <div class="cs-key-head">
                <strong>${esc(it.title)}</strong>
                <span>${esc(it.variantLabel || 'Standard')} · Qty ${esc(it.qty || 1)}</span>
              </div>
              <div class="cs-key-code">
                <code>${esc(it.key)}</code>
                <button type="button" class="cs-copy-btn" data-copy-val="${esc(it.key)}">Copy key</button>
              </div>
            </div>`).join('')}
        </div>
        ${downloads.length ? `<div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;justify-content:center;">${downloads.map((d) => `<a href="${esc(d.url)}" class="cs-btn-ghost">Download ${esc(d.filename)}</a>`).join('')}</div>` : ''}
        <div class="cs-success-actions">
          <a href="/account/?tab=orders" class="cs-btn-ghost">My orders</a>
          <a href="/api/orders/${encodeURIComponent(ord.orderId)}/invoice.pdf" target="_blank" rel="noopener" class="cs-btn-ghost">Download Invoice PDF</a>
          <a href="/store/" class="cs-btn-ghost">Back to store →</a>
        </div>
      </section>`
    : st === 'pending' && cMeta
      ? `
      <section id="cs-invoice-live" class="cs-card" style="max-width:700px;margin:0 auto;display:grid;gap:20px;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <div style="font-size:12px;color:#7cc2ff;font-weight:700;letter-spacing:.06em;text-transform:uppercase;">${esc(ord.invoiceNumber)} · Order #${esc(ord.orderId)} · ${esc(cMeta.network)}</div>
            <h2 style="margin:4px 0 0;font-size:24px;">Send ${esc(cMeta.coinName)}</h2>
          </div>
          <span id="cs-inv-timer" style="padding:7px 14px;border-radius:999px;background:rgba(77,163,255,.12);border:1px solid rgba(77,163,255,.35);color:#7cc2ff;font-weight:700;font-size:14px;font-variant-numeric:tabular-nums;">01:00:00</span>
        </div>

        <div style="display:grid;grid-template-columns:200px minmax(0,1fr);gap:22px;align-items:center;">
          <div style="background:#0d1017;border:1px solid rgba(255,255,255,.09);border-radius:14px;padding:12px;display:grid;place-items:center;">
            <img src="${qrUrl}" alt="Payment QR" width="176" height="176" style="display:block;border-radius:8px;" />
          </div>
          <div style="display:grid;gap:14px;min-width:0;">
            <div>
              <div style="font-size:11.5px;color:#8a8a91;margin-bottom:4px;">EXACT AMOUNT TO SEND (${esc(totalFormatted)} · -5% included)</div>
              <div class="cs-crypto-addr-box" style="margin:0;">
                <code style="font-size:17px;color:#4da3ff;font-weight:700;">${esc(cMeta.expectedAmount)} ${esc(cMeta.coin)}</code>
                <button type="button" class="cs-mini-copy" data-copy-val="${esc(cMeta.expectedAmount)}">Copy</button>
              </div>
            </div>
            <div>
              <div style="font-size:11.5px;color:#8a8a91;margin-bottom:4px;">${esc(cMeta.network.toUpperCase())} ADDRESS</div>
              <div class="cs-crypto-addr-box" style="margin:0;">
                <code style="font-size:12.5px;word-break:break-all;">${esc(cMeta.address)}</code>
                <button type="button" class="cs-mini-copy" data-copy-val="${esc(cMeta.address)}">Copy</button>
              </div>
            </div>
          </div>
        </div>

        <div id="cs-inv-status" style="padding:13px 16px;border-radius:12px;background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.3);color:#fcd34d;font-size:13.5px;font-weight:600;">
          ● Waiting for payment on ${esc(cMeta.network)}... you have 1 hour to complete this transfer. Checking blockchain every 6s.
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-top:10px;border-top:1px solid rgba(255,255,255,.07);">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="cs-btn-ghost" id="cs-copy-inv-url">Copy invoice link</button>
            <a href="/api/orders/${encodeURIComponent(ord.orderId)}/invoice.pdf" target="_blank" rel="noopener" class="cs-btn-ghost">Invoice PDF</a>
          </div>
          <a href="/account/?tab=orders" class="cs-btn-ghost">My orders →</a>
        </div>
      </section>
      <script>
        (() => {
          const orderId = ${JSON.stringify(ord.orderId)};
          const expiresAt = ${Number(ord.expiresAt || 0)};
          const explorerTx = ${JSON.stringify(cMeta.explorerTx || '')};
          const timerEl = document.getElementById('cs-inv-timer');
          const statusEl = document.getElementById('cs-inv-status');
          const copyUrlBtn = document.getElementById('cs-copy-inv-url');
          if (copyUrlBtn) {
            copyUrlBtn.addEventListener('click', () => {
              navigator.clipboard?.writeText(window.location.href).catch(() => {});
              copyUrlBtn.textContent = 'Link copied!';
              setTimeout(() => { copyUrlBtn.textContent = 'Copy invoice link'; }, 1600);
            });
          }
          const tick = () => {
            const rem = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
            const h = Math.floor(rem / 3600);
            const m = Math.floor((rem % 3600) / 60);
            const s = rem % 60;
            if (timerEl) timerEl.textContent = String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
            if (rem <= 0 && statusEl) {
              statusEl.textContent = '● This invoice has expired (1 hour window ended). Please create a new order.';
              statusEl.style.color = '#f87171';
              statusEl.style.borderColor = 'rgba(239,68,68,.35)';
              statusEl.style.background = 'rgba(239,68,68,.12)';
            }
          };
          tick();
          const tInt = setInterval(tick, 1000);
          const pInt = setInterval(async () => {
            try {
              const r = await fetch('/api/orders/' + encodeURIComponent(orderId), { credentials: 'same-origin' });
              const d = await r.json();
              if (!d || !d.ok) return;
              if (d.orderStatus === 'paid' || d.status === 'confirmed') {
                clearInterval(tInt); clearInterval(pInt);
                window.location.reload();
              } else if (d.status === 'detected' && statusEl) {
                statusEl.style.background = 'rgba(77,163,255,.14)';
                statusEl.style.borderColor = 'rgba(77,163,255,.4)';
                statusEl.style.color = '#7cc2ff';
                statusEl.innerHTML = '● Payment detected on chain! Waiting for confirmations... ' + (d.txHash && explorerTx ? '<a href="' + explorerTx + encodeURIComponent(d.txHash) + '" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline;">View TX ↗</a>' : '');
              } else if (d.status === 'underpaid' && statusEl) {
                statusEl.style.background = 'rgba(239,68,68,.12)';
                statusEl.style.borderColor = 'rgba(239,68,68,.35)';
                statusEl.style.color = '#fca5a5';
                statusEl.textContent = d.message || 'Underpayment detected. Please contact support with your TX hash.';
              } else if (d.orderStatus === 'expired' || d.status === 'expired') {
                clearInterval(tInt); clearInterval(pInt);
                window.location.reload();
              }
            } catch {}
          }, 6000);
        })();
      </script>`
      : st === 'pending' && ord.paymentMethod === 'stripe'
      ? `
      <section class="cs-card" style="max-width:620px;margin:0 auto;text-align:center;display:grid;gap:14px;padding:34px;">
        <div style="font-size:12px;color:#7cc2ff;text-transform:uppercase;letter-spacing:.08em;font-weight:700;">${esc(ord.invoiceNumber)} · Order #${esc(ord.orderId)}</div>
        <h2 style="margin:0;font-size:26px;">Awaiting Stripe Card Payment</h2>
        <p style="margin:0;color:#8a8a91;font-size:14.5px;">This order has not been paid yet (${esc(totalFormatted)}). If you just completed payment, refresh in a few seconds — otherwise return to checkout to complete your payment.</p>
        <div style="display:flex;gap:10px;justify-content:center;margin-top:8px;flex-wrap:wrap;">
          <a href="/store/cart/" class="cs-cta" style="width:auto;padding:0 22px;height:42px;text-decoration:none;display:inline-flex;align-items:center;">Return to checkout →</a>
          <a href="/account/?tab=orders" class="cs-btn-ghost">My orders</a>
        </div>
      </section>`
      : `
      <section class="cs-card" style="max-width:620px;margin:0 auto;text-align:center;display:grid;gap:14px;padding:34px;">
        <div style="font-size:12px;color:#8a8a91;text-transform:uppercase;letter-spacing:.08em;">${esc(ord.invoiceNumber)} · Order #${esc(ord.orderId)}</div>
        <h2 style="margin:0;font-size:26px;">Invoice ${esc(st.toUpperCase().replace(/_/g, ' '))}</h2>
        <p style="margin:0;color:#8a8a91;font-size:14.5px;">
          ${st === 'expired' ? 'The 1-hour payment window for this invoice has expired. Please place a fresh order in the store.' : st === 'late_payment_review' ? 'A late payment was detected after expiration and is queued for manual admin review.' : 'This order is no longer active.'}
        </p>
        <div style="display:flex;gap:10px;justify-content:center;margin-top:8px;">
          <a href="/store/" class="cs-cta" style="width:auto;padding:0 22px;height:42px;text-decoration:none;display:inline-flex;align-items:center;">Back to store →</a>
          <a href="/account/?tab=orders" class="cs-btn-ghost">My orders</a>
        </div>
      </section>`;

  const mainHtml = `
    <link rel="stylesheet" href="/assets/checkout.css?v=coreblue17">
    <main class="cs-checkout" style="padding-top:34px;padding-bottom:64px;">
      ${bodyHtml}
      <script>
        document.querySelectorAll('[data-copy-val]').forEach((b) => {
          b.addEventListener('click', () => {
            navigator.clipboard?.writeText(b.getAttribute('data-copy-val')).catch(() => {});
            const prev = b.textContent;
            b.textContent = 'Copied!';
            setTimeout(() => { b.textContent = prev; }, 1400);
          });
        });
      </script>
    </main>`;

  return shellTop.replace(/<title>.*?<\/title>/i, `<title>Invoice ${esc(ord.invoiceNumber)} - SlickCheats</title>`) + mainHtml + tailScripts;
}

const dbCtx = createDatabase({
  ROOT,
  SUPABASE_URL,
  SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '',
});
const orderStore = createOrderStore({ dbCtx, catalog, CURRENCIES });
const affiliateStore = createAffiliateStore({ dbCtx });

const shopStorage = createShopStorage({
  url: SUPABASE_URL,
  serviceKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
});

async function listLoaderFiles() {
  try {
    return await shopStorage.listLoaders();
  } catch (error) {
    console.warn('[Download listing]', error.name);
    return [];
  }
}

async function sendTransactionalEmail(message) {
  const entry = await sec.sendTransactionalEmail(message);
  await dbCtx.query('INSERT INTO shop_runtime.mail_delivery_logs (entry) VALUES ($1)', [JSON.stringify(entry)]);
  return entry;
}

async function settleOrder(orderId, metadata) {
  try {
    return await dbCtx.runTx(async () => {
      const order = await orderStore.lockOrder(orderId);
      if (!order) return { ok: false, status: 404, error: 'Order not found.' };
      if (order.status === 'paid') return { ok: true, alreadyPaid: true, order };
      if (order.status !== 'pending' && !(metadata.isAdminOverride && order.status === 'late_payment_review')) {
        return { ok: false, status: 409, error: 'Order is not eligible for settlement.' };
      }

      if (metadata.txHash && !await orderStore.reservePaymentTransaction(orderId, metadata.txHash, metadata.coin, metadata.amountReceived)) {
        return { ok: false, status: 409, error: 'Transaction has already been used for another order.' };
      }

      const { rows } = await dbCtx.query(
        'SELECT public.core_settle_order($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::numeric,$7::numeric,$8::numeric,$9::jsonb,$10::text,$11::text) AS settlement',
        [order.userId, order.orderId, order.email, order.paymentMethod, order.currency, order.subEur,
          order.discEur, order.totalEur, JSON.stringify(order.items), order.clientIp, order.coupon || '']
      );
      const settlement = rows[0]?.settlement;
      const items = settlement?.items;
      const qty = order.items.reduce((sum, item) => sum + item.qty, 0);
      if (!settlement?.ok || !Array.isArray(items) || items.length !== qty
        || !items.every((item) => item?.qty === 1 && typeof item.key === 'string' && item.key.trim())
        || new Set(items.map((item) => item.key)).size !== qty) {
        throw new Error('Incomplete license delivery');
      }

      const paid = await orderStore.markOrderPaid(orderId, { ...metadata, issuedItems: items });
      if (!paid.ok) throw new Error('Order could not be marked paid');
      if (!paid.alreadyPaid) {
        await removePaidItemsFromCart(paid.order);
        await affiliateStore.recordConversion(paid.order).catch((e) => console.error('[Affiliate conversion]', e && e.message));
      }
      return { ...paid, newBalance: Number(settlement.balance) || 0 };
    });
  } catch (error) {
    if (error.code === 'P0001' && ['Insufficient balance', 'Account is banned', 'License inventory unavailable'].includes(error.message)) {
      return { ok: false, status: 409, declined: true, error: error.message };
    }
    console.error('[Order settlement]', error.code || error.name);
    return { ok: false, status: 503, error: 'Order settlement is temporarily unavailable.' };
  }
}

async function finalizePaidOrder(orderId, { actor, source, txHash = null, coin = null, amountReceived = null, note = '', isAdminOverride = false }) {
  const paidRes = await settleOrder(orderId, { actor, source, txHash, coin, amountReceived, note, isAdminOverride });
  if (!paidRes.ok) return paidRes;
  const newBalance = paidRes.newBalance || 0;
  const ord = paidRes.order;
  const totalFormatted = fmt(ord.totalEur / CURRENCIES.EUR.rate, ord.currency);

  if (!paidRes.alreadyPaid) {
    // Fire Completed Discord Webhook
    const meta = ord.crypto ? (cryptoPay.COIN_META[ord.crypto.coin] || {}) : {};
    sendOrderWebhook('completed', {
      orderId: ord.orderId,
      username: ord.username,
      email: ord.email,
      userId: ord.userId,
      methodLabel: ord.paymentMethodLabel,
      subEur: ord.subEur,
      discEur: ord.discEur,
      coupon: ord.coupon,
      totalEur: ord.totalEur,
      totalFormatted,
      items: ord.deliveredItems,
      clientIp: ord.clientIp,
      extraField: ord.txHash
        ? { name: 'Blockchain TX', value: meta.explorerTx ? `[View TX](${meta.explorerTx}${ord.txHash})` : `\`${ord.txHash}\``, inline: true }
        : { name: 'Confirmed By', value: String(actor || source || 'Verified Payment'), inline: true },
    }).catch(() => {});

    // Send Payment Confirmation + Download Link Email
    const pdfBuf = sec.generateInvoicePdf(ord);
    const keysListHtml = (ord.deliveredItems || [])
      .map((it) => `<li><strong>${esc(it.title)}</strong> (${esc(it.variantLabel)}): <code>${esc(it.key)}</code></li>`)
      .join('');
    sendTransactionalEmail({
      to: ord.email,
      subject: `SlickCheats Payment Confirmed — Invoice ${ord.invoiceNumber}`,
      html: `<p>Your payment for order <strong>${esc(ord.orderId)}</strong> (${esc(ord.invoiceNumber)}) has been confirmed.</p><ul>${keysListHtml}</ul><p>Access your keys and downloads anytime in your SlickCheats Account.</p>`,
      attachments: [{ filename: `${ord.invoiceNumber}.pdf`, content: pdfBuf }],
    }).catch(() => {});
  }

  return { ok: true, alreadyPaid: paidRes.alreadyPaid, order: ord, newBalance };
}

async function verifyAndFulfillStripeSession(orderId, sessionId) {
  if (!stripeClient || !sessionId || !/^cs_(?:live|test)_[a-zA-Z0-9]+$/.test(String(sessionId))) {
    return { ok: false, error: 'Invalid Stripe session.' };
  }
  const ord = await orderStore.getOrder(orderId);
  if (!ord) return { ok: false, status: 404, error: 'Order not found.' };
  if (ord.status === 'paid') return { ok: true, alreadyPaid: true, order: ord };
  if (ord.paymentMethod !== 'stripe') return { ok: false, status: 400, error: 'Order is not a Stripe checkout order.' };

  const session = await stripeClient.checkout.sessions.retrieve(String(sessionId));
  if (!session || session.payment_status !== 'paid') {
    return { ok: false, status: 402, error: 'Stripe payment is not completed yet.' };
  }
  const metaOrderId = String((session.metadata && session.metadata.orderId) || session.client_reference_id || '').trim().toUpperCase();
  if (metaOrderId !== ord.orderId) {
    await orderStore.appendAuditLog({ actor: 'stripe', action: 'stripe.order_mismatch', orderId: ord.orderId, got: metaOrderId, sessionId });
    return { ok: false, status: 403, error: 'Stripe session does not match this order.' };
  }
  const paidCents = session.amount_total;
  const paidEur = paidCents / 100;
  const paidCurrency = String(session.currency || '').toUpperCase();
  if (paidCurrency !== 'EUR' || !Number.isSafeInteger(paidCents) || paidCents !== Math.round(ord.totalEur * 100)) {
    await orderStore.appendAuditLog({ actor: 'stripe', action: 'stripe.amount_mismatch', orderId: ord.orderId, expected: ord.totalEur, got: paidEur, currency: paidCurrency, sessionId });
    return { ok: false, status: 400, error: 'Stripe payment amount mismatch.' };
  }

  const txId = typeof session.payment_intent === 'string' && session.payment_intent ? session.payment_intent : session.id;
  const fin = await finalizePaidOrder(ord.orderId, {
    actor: 'stripe-checkout',
    source: `stripe:${session.id}`,
    txHash: txId,
    coin: 'EUR',
    amountReceived: paidEur,
    note: `Verified Stripe Checkout session ${session.id}`,
  });
  return fin;
}

const adminHandler = createAdminHandler({
  ROOT,
  SUPABASE_URL,
  SUPABASE_PUB_KEY,
  sbRest,
  getAuthUser,
  readBody,
  CURRENCIES,
  sec,
  orderStore,
  finalizePaidOrder,
  shopStorage,
  sendTransactionalEmail,
  parseCookies,
});

async function handleRequest(req, res) {
  sec.applySecurityHeaders(req, res);
  const cookies = parseCookies(req);
  sec.ensureCsrfCookie(req, res, cookies);

  let pathname;
  let query;
  try {
    if (!req.url.startsWith('/') || req.url.startsWith('//')) throw new Error('Invalid request target');
    pathname = decodeURIComponent(req.url.split('?', 1)[0]);
    query = Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, error: 'Malformed URL.' }));
  }

  // Admin Panel, Admin APIs, Developer REST APIs (/api/v1/*), Public Coupon/Settings APIs
  try {
    const handled = await adminHandler.handle(req, res, pathname, query);
    if (handled || res.writableEnded) {
      if (req.method !== 'GET' && /^\/api\/admin\/(?:products|categories|seed-catalog)/.test(pathname)) {
        refreshCatalog({ fresh: true }).catch(() => {});
      }
      return;
    }
  } catch (err) {
    console.error('[Admin Handler Error]', err.name);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Internal server error.') }));
    }
    return;
  }

  const checkout = req.method === 'POST' && ['/api/stripe/create-checkout', '/api/crypto/create-invoice',
    '/api/orders/checkout', '/api/checkout/complete'].includes(pathname);
  if (checkout || !pathname.startsWith('/api/')) await refreshCatalog({ fresh: checkout });

  // -1. Affiliate System: Direct Redirect (/r/:code), ?ref= Cookie Capture, Click Beacon & /affiliateadmin
  const affRedirectMatch = pathname.match(/^\/r\/([a-zA-Z0-9_-]{2,32})\/?$/);
  if (affRedirectMatch && req.method === 'GET') {
    try {
      const code = affRedirectMatch[1];
      const ip = adminHandler.getClientIp(req);
      const ua = req.headers['user-agent'] || '';
      const rec = await affiliateStore.recordClick({
        code,
        ip,
        userAgent: ua,
        landingPath: pathname,
        referer: req.headers.referer || '',
      });
      if (rec.link && rec.link.active) {
        sec.appendCookie(res, sec.buildCookie('sc_ref', rec.link.code, { req, httpOnly: true, sameSite: 'Lax', maxAge: 30 * 24 * 60 * 60 }));
        if (rec.verifyToken) {
          sec.appendCookie(res, sec.buildCookie('sc_ref_click', rec.verifyToken, { req, httpOnly: false, sameSite: 'Lax', maxAge: 300 }));
        }
        const dest = rec.link.target_route && rec.link.target_route.startsWith('/') ? rec.link.target_route : '/';
        res.writeHead(302, { Location: dest, 'Cache-Control': 'no-store' });
        return res.end();
      }
      res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
      return res.end();
    } catch {
      res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
      return res.end();
    }
  }

  if (req.method === 'GET' && query && query.ref && !pathname.startsWith('/api/') && !pathname.startsWith('/assets/')) {
    try {
      const ip = adminHandler.getClientIp(req);
      const ua = req.headers['user-agent'] || '';
      const rec = await affiliateStore.recordClick({
        code: query.ref,
        ip,
        userAgent: ua,
        landingPath: pathname,
        referer: req.headers.referer || '',
      });
      if (rec.link && rec.link.active) {
        sec.appendCookie(res, sec.buildCookie('sc_ref', rec.link.code, { req, httpOnly: true, sameSite: 'Lax', maxAge: 30 * 24 * 60 * 60 }));
        if (rec.verifyToken) {
          sec.appendCookie(res, sec.buildCookie('sc_ref_click', rec.verifyToken, { req, httpOnly: false, sameSite: 'Lax', maxAge: 300 }));
        }
      }
    } catch {}
  }

  if (pathname === '/api/affiliate/verify-click' && req.method === 'POST') {
    try {
      const ip = adminHandler.getClientIp(req);
      const rl = sec.checkRateLimit(`affv:${ip}`, 60, 60 * 1000);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false }));
      }
      const body = await readBody(req, 8 * 1024);
      const parsedBody = JSON.parse(body.toString('utf8') || '{}');
      const token = String(parsedBody.token || cookies.sc_ref_click || '').trim();
      const result = await affiliateStore.verifyClick({ token, ip, userAgent: req.headers['user-agent'] || '' });
      sec.appendCookie(res, sec.buildCookie('sc_ref_click', '', { req, httpOnly: false, sameSite: 'Lax', maxAge: 0 }));
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(result));
    } catch {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false }));
    }
  }

  if ((pathname === '/affiliateadmin' || pathname === '/affiliateadmin/') && req.method === 'GET') {
    const authed = verifyAdminSession(cookies.sc_aff_admin);
    const html = renderAffiliateAdminHtml({ authenticated: authed, origin: getPublicOrigin(req) });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(html);
  }

  if (pathname === '/api/affiliateadmin/login' && req.method === 'POST') {
    try {
      const ip = adminHandler.getClientIp(req);
      const rl = sec.checkRateLimit(`afflogin:${ip}`, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(rl.retryAfterSec) });
        return res.end(JSON.stringify({ ok: false, error: 'Too many login attempts. Wait 15 minutes.' }));
      }
      const csrf = sec.verifyCsrf(req, cookies);
      if (!csrf.ok) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: csrf.reason }));
      }
      const body = await readBody(req, 8 * 1024);
      const { password } = JSON.parse(body.toString('utf8') || '{}');
      if (!password || !sec.timingSafeEq(String(password), AFFILIATE_ADMIN_PASSWORD)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Incorrect password.' }));
      }
      const sessionVal = signAdminSession(Date.now() + 12 * 60 * 60 * 1000);
      sec.appendCookie(res, sec.buildCookie('sc_aff_admin', sessionVal, { req, httpOnly: true, sameSite: 'Lax', maxAge: 12 * 60 * 60 }));
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true }));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'Invalid request.' }));
    }
  }

  if (pathname === '/api/affiliateadmin/logout' && req.method === 'POST') {
    const csrf = sec.verifyCsrf(req, cookies);
    if (!csrf.ok) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: csrf.reason }));
    }
    sec.appendCookie(res, sec.buildCookie('sc_aff_admin', '', { req, httpOnly: true, sameSite: 'Lax', maxAge: 0 }));
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (pathname.startsWith('/api/affiliateadmin/')) {
    if (!verifyAdminSession(cookies.sc_aff_admin)) {
      res.writeHead(401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: 'Unauthorized.' }));
    }
    if (pathname === '/api/affiliateadmin/dashboard' && req.method === 'GET') {
      try {
        await refreshCatalog();
        const data = await affiliateStore.getDashboardData(catalog);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ ok: true, data }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Could not load affiliate dashboard.') }));
      }
    }
    const csrf = sec.verifyCsrf(req, cookies);
    if (!csrf.ok) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: csrf.reason }));
    }
    if (pathname === '/api/affiliateadmin/links' && req.method === 'POST') {
      try {
        await refreshCatalog();
        const body = await readBody(req, 16 * 1024);
        const payload = JSON.parse(body.toString('utf8') || '{}');
        const created = await affiliateStore.createLink(payload, catalog);
        res.writeHead(created.ok ? 201 : 400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(created));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Invalid affiliate payload.') }));
      }
    }
    const affCodeMatch = pathname.match(/^\/api\/affiliateadmin\/links\/([a-zA-Z0-9_-]{2,32})$/);
    if (affCodeMatch && req.method === 'PATCH') {
      try {
        await refreshCatalog();
        const body = await readBody(req, 16 * 1024);
        const payload = JSON.parse(body.toString('utf8') || '{}');
        const updated = await affiliateStore.updateLink(affCodeMatch[1], payload, catalog);
        res.writeHead(updated.ok ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(updated));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Update failed.') }));
      }
    }
    if (affCodeMatch && req.method === 'DELETE') {
      const del = await affiliateStore.deleteLink(affCodeMatch[1]);
      res.writeHead(del.ok ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(del));
    }
  }

  // 0. Supabase Auth & Account APIs
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    try {
      const ip = adminHandler.getClientIp(req);
      const rl = sec.checkRateLimit(`reg:${ip}`, 5, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(rl.retryAfterSec) });
        return res.end(JSON.stringify({ ok: false, error: 'Too many registration attempts. Try again later.' }));
      }
      const body = await readBody(req);
      const { email, password, username } = parseFormBody(body, req.headers['content-type'] || '');
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim()) || !password || String(password).length < 8) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Valid email and password (min 8 characters) required.' }));
      }
      const cleanName = (username || email.split('@')[0]).trim().slice(0, 32);
      const r = await sbAuth('/auth/v1/signup', {
        method: 'POST',
        body: { email: email.trim(), password, data: { username: cleanName, orders: [] } },
      });
      if (!r.ok) {
        // Generic error to prevent account enumeration
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Unable to complete registration with those details.' }));
      }
      let accessToken = r.data.access_token;
      let refreshToken = r.data.refresh_token;
      let userObj = r.data.user || r.data;
      if (!accessToken) {
        const loginR = await sbAuth('/auth/v1/token?grant_type=password', {
          method: 'POST',
          body: { email: email.trim(), password },
        });
        if (loginR.ok && loginR.data.access_token) {
          accessToken = loginR.data.access_token;
          refreshToken = loginR.data.refresh_token;
          userObj = loginR.data.user;
        }
      }
      if (accessToken) setAuthCookies(res, accessToken, refreshToken, req);
      await orderStore.appendAuditLog({ actor: userObj?.id || 'register', action: 'auth.register', ip });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, user: formatUser(userObj) }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Authentication service unavailable.') }));
    }
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const ip = adminHandler.getClientIp(req);
      const rl = sec.checkRateLimit(`login:${ip}`, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(rl.retryAfterSec) });
        return res.end(JSON.stringify({ ok: false, error: 'Too many login attempts. Please wait and try again.' }));
      }
      const body = await readBody(req);
      const { email, password } = parseFormBody(body, req.headers['content-type'] || '');
      if (!email || !password) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Email and password are required.' }));
      }
      const lock = sec.isAccountLocked(email);
      if (lock.locked) {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(lock.retryAfterSec) });
        return res.end(JSON.stringify({ ok: false, error: 'Account temporarily locked due to failed logins. Try again later.' }));
      }
      const r = await sbAuth('/auth/v1/token?grant_type=password', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      if (!r.ok || !r.data.access_token) {
        sec.recordLoginFailure(email);
        await orderStore.appendAuditLog({ actor: 'anonymous', action: 'auth.login_failed', email: String(email).trim().toLowerCase(), ip });
        res.writeHead(401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ ok: false, error: 'Invalid email or password.' }));
      }
      sec.clearLoginFailures(email);
      const loggedUser = await hydrateFromTables(formatUser(r.data.user), r.data.access_token);
      if (loggedUser.isBanned) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'This account is suspended.' }));
      }
      setAuthCookies(res, r.data.access_token, r.data.refresh_token, req);
      await orderStore.appendAuditLog({ actor: loggedUser.id, action: 'auth.login_success', role: loggedUser.role, ip });
      delete loggedUser._token;
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, user: loggedUser }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Authentication service unavailable.') }));
    }
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    try {
      const user = await getAuthUser(req, res);
      if (user) delete user._token;
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(user ? { authenticated: true, user } : { authenticated: false }));
    } catch {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ authenticated: false }));
    }
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const cookies = parseCookies(req);
    if (cookies.core_at) {
      sbAuth('/auth/v1/logout', { method: 'POST', token: cookies.core_at }).catch(() => {});
    }
    setAuthCookies(res, '', '');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }

  // =========================================================================
  // AUTHORITATIVE ORDER, INVOICE, PAYMENT, WEBHOOK & SIGNED DOWNLOAD FLOW
  // =========================================================================

  // 1. Create Pending Order + Invoice BEFORE Payment (Crypto or Invoice Checkout)
  if ((pathname === '/api/crypto/create-invoice' || pathname === '/api/orders/checkout') && req.method === 'POST') {
    try {
      const ip = adminHandler.getClientIp(req);
      const rl = sec.checkRateLimit(`checkout:${ip}`, 20, 10 * 60 * 1000);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(rl.retryAfterSec) });
        return res.end(JSON.stringify({ ok: false, error: 'Too many checkout requests. Please wait a moment.' }));
      }
      const csrf = sec.verifyCsrf(req, cookies);
      if (!csrf.ok) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: csrf.reason }));
      }

      const { sid, currency } = getSession(req, res);
      const items = await orderStore.loadCart(sid);
      const user = await getAuthUser(req, res).catch(() => null);
      const body = await readBody(req);
      const parsedBody = JSON.parse(body.toString('utf8') || '{}');
      const { email, coin, promoCode } = parsedBody;

      if (!items.length) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Your cart is empty.' }));
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Please enter a valid email address.' }));
      }
      if (user && user.isBanned) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Your account is suspended.' }));
      }

      const selCoin = cryptoPay.COIN_META[String(coin || 'LTC').toUpperCase()]
        ? String(coin || 'LTC').toUpperCase()
        : 'LTC';
      const addrs = cryptoPay.getConfiguredAddresses();
      const targetAddress = addrs[selCoin];
      if (!targetAddress) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: `${cryptoPay.COIN_META[selCoin].name} payment is currently unavailable.` }));
      }

      // Server-side authoritative pricing preview for coupon validation (NEVER trust client prices)
      const resolvedCheck = orderStore.resolveAuthoritativeItems(items);
      if (!resolvedCheck.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: resolvedCheck.error }));
      }
      const previewSubEur = Math.round(resolvedCheck.items.reduce((s, it) => s + it.lineTotalEur, 0) * 100) / 100;
      const previewAfterCrypto = Math.max(0, Math.round(previewSubEur * 0.95 * 100) / 100);

      // Validate coupon strictly against DB (no hardcoded fallback)
      let promoDisc = 0;
      let appliedCoupon = '';
      if (promoCode && String(promoCode).trim()) {
        const cRes = await adminHandler.sbAnonRpc('core_validate_coupon', {
          p_code: String(promoCode).trim(),
          p_subtotal_eur: previewAfterCrypto,
          p_email: String(email).trim(),
          p_routes: resolvedCheck.items.map((i) => i.route),
        });
        if (cRes.ok && cRes.data && cRes.data.valid) {
          promoDisc = parseFloat(cRes.data.discount_eur) || 0;
          appliedCoupon = cRes.data.code || String(promoCode).trim().toUpperCase();
        }
      }

      const eurPrices = await cryptoPay.fetchLiveEurPrices();
      const coinRateEur = eurPrices[selCoin];
      const meta = cryptoPay.COIN_META[selCoin];

      if (!Number.isFinite(coinRateEur) || coinRateEur <= 0) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Crypto pricing is temporarily unavailable.' }));
      }

      const created = await orderStore.createPendingOrder({
        cartItems: items,
        email: String(email).trim(),
        username: user?.username || String(email).trim().split('@')[0] || 'Guest',
        userId: user?.id || null,
        sessionId: sid,
        currency,
        paymentMethod: 'crypto',
        paymentMethodLabel: `Crypto (${meta.name})`,
        couponCode: appliedCoupon,
        couponDiscountEur: promoDisc,
        cryptoDiscountPct: 5,
        getCryptoMeta: async (totalEur) => ({
          coin: selCoin,
          coinName: meta.name,
          network: meta.network,
          address: targetAddress,
          expectedAmount: cryptoPay.computeUniqueAmount(totalEur, coinRateEur, selCoin, await orderStore.getPreviouslyIssuedCryptoAmounts(selCoin)),
          coinRateEur,
          uriPrefix: meta.uriPrefix,
          explorerTx: meta.explorerTx,
        }),
        clientIp: ip,
      });

      if (!created.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: created.error }));
      }

      const ord = created.order;
      if (cookies.sc_ref) await affiliateStore.attachOrderRef(ord.orderId, cookies.sc_ref).catch(() => {});
      const expectedAmount = ord.crypto.expectedAmount;
      const totalFormatted = fmt(ord.totalEur / CURRENCIES.EUR.rate, ord.currency);

      // Fire Pending Order Discord Webhook
      sendOrderWebhook('pending', {
        orderId: ord.orderId,
        username: ord.username,
        email: ord.email,
        userId: ord.userId,
        methodLabel: ord.paymentMethodLabel,
        subEur: ord.subEur,
        discEur: ord.discEur,
        coupon: ord.coupon,
        totalEur: ord.totalEur,
        totalFormatted,
        items: ord.items,
        clientIp: ip,
        extraField: { name: 'Invoice & Deposit', value: `\`${ord.invoiceNumber}\` · \`${targetAddress}\``, inline: false },
      }).catch(() => {});

      // Send Invoice PDF Email to customer
      const pdfBuf = sec.generateInvoicePdf(ord);
      sendTransactionalEmail({
        to: ord.email,
        subject: `SlickCheats Invoice ${ord.invoiceNumber} — Awaiting Payment`,
        html: `<p>Thank you for your order <strong>${esc(ord.orderId)}</strong>.</p><p>Invoice <strong>${esc(ord.invoiceNumber)}</strong> is attached as PDF. Status: <strong>PENDING</strong>.</p><p>Send exactly <code>${expectedAmount} ${selCoin}</code> to <code>${targetAddress}</code> on ${esc(meta.network)}.</p>`,
        attachments: [{ filename: `${ord.invoiceNumber}.pdf`, content: pdfBuf }],
      }).catch(() => {});

      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({
        ok: true,
        invoice: {
          orderId: ord.orderId,
          invoiceNumber: ord.invoiceNumber,
          status: ord.status,
          coin: selCoin,
          coinName: meta.name,
          network: meta.network,
          address: targetAddress,
          expectedAmount,
          totalEur: ord.totalEur,
          totalFormatted,
          expiresAt: ord.expiresAt,
          explorerTx: meta.explorerTx,
          uriPrefix: meta.uriPrefix,
          invoiceUrl: `/invoice/${encodeURIComponent(ord.orderId)}`,
          invoicePdfUrl: `/api/orders/${encodeURIComponent(ord.orderId)}/invoice.pdf`,
        },
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Could not create invoice.') }));
    }
  }

  // 2. Customer Order Status & Live Blockchain Poll (STRICT IDOR CHECK; keys ONLY when status === 'paid')
  const orderStatusMatch = pathname.match(/^\/api\/(?:crypto\/status|orders)\/([A-Z0-9-]+)$/i);
  if (orderStatusMatch && req.method === 'GET') {
    try {
      const orderId = orderStatusMatch[1].toUpperCase();
      const ord = await orderStore.getOrder(orderId);
      const { sid } = getSession(req, res);
      const user = await getAuthUser(req, res).catch(() => null);

      if (!ord || !orderStore.canAccessOrder(ord, { user, sessionId: sid })) {
        res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ ok: false, error: 'Order not found.' }));
      }

      // If pending OR expired crypto order, check blockchain live (with single-use TX hash check)
      if ((ord.status === 'pending' || ord.status === 'expired') && ord.paymentMethod === 'crypto' && ord.crypto) {
        const check = await cryptoPay.checkBlockchainPayment(
          {
            coin: ord.crypto.coin,
            address: ord.crypto.address,
            expectedAmount: ord.crypto.expectedAmount,
            createdAt: ord.createdAt,
          },
          { isTxHashUsed: (h) => orderStore.isTxHashUsed(h, ord.orderId) }
        );
        if (check.found) {
          // Expired invoice received a late payment -> DO NOT auto-deliver; flag for manual admin review!
          if (ord.status === 'expired') {
            await orderStore.updateOrderStatus(ord.orderId, 'late_payment_review', {
              actor: 'blockchain-verifier',
              txHash: check.txHash,
              note: `Late payment detected after expiry (${check.receivedAmount} ${ord.crypto.coin}, state=${check.paymentState}). Requires admin review.`,
            });
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            return res.end(JSON.stringify({
              ok: true,
              status: 'late_payment_review',
              orderStatus: 'late_payment_review',
              txHash: check.txHash,
              message: 'Payment arrived after invoice expiration and has been flagged for manual admin review.',
            }));
          }

          if (check.paymentState === 'underpaid') {
            await orderStore.updateCryptoProgress(ord.orderId, { txHash: check.txHash, confirmations: check.confirmations || 0 });
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            return res.end(JSON.stringify({
              ok: true,
              status: 'underpaid',
              orderStatus: ord.status,
              txHash: check.txHash,
              receivedAmount: check.receivedAmount,
              expectedAmount: ord.crypto.expectedAmount,
              message: `Underpayment detected: received ${check.receivedAmount} ${ord.crypto.coin}, expected ${ord.crypto.expectedAmount} ${ord.crypto.coin} (short by ${check.shortfall} ${ord.crypto.coin}). Open a ticket with your TX hash so staff can assist.`,
            }));
          }

          await orderStore.updateCryptoProgress(ord.orderId, { txHash: check.txHash, confirmations: check.confirmations || 0 });
          if (check.confirmed) {
            const noteStr = check.paymentState === 'overpaid'
              ? `Verified on-chain (${ord.crypto.network}, ${check.confirmations} confs, overpaid by ${check.overpayment} ${ord.crypto.coin})`
              : `Verified on-chain (${ord.crypto.network}, ${check.confirmations} confirmations)`;
            const fulfillment = await finalizePaidOrder(ord.orderId, {
              actor: 'blockchain-verifier',
              source: `blockchain:${ord.crypto.coin}`,
              txHash: check.txHash,
              coin: ord.crypto.coin,
              amountReceived: check.receivedAmount,
              note: noteStr,
            });
            if (!fulfillment.ok) {
              res.writeHead(fulfillment.status || 503, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify({ ok: false, error: fulfillment.error }));
            }
          } else {
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            return res.end(JSON.stringify({
              ok: true,
              status: 'detected',
              txHash: check.txHash,
              confirmations: check.confirmations || 0,
              minConfirmations: check.minConfirmations || 1,
            }));
          }
        }
      }

      const fresh = await orderStore.getOrder(orderId);
      const sanitized = orderStore.sanitizeOrderForCustomer(fresh, {
        includeDownloadLinks: fresh.status === 'paid',
        loaderFiles: fresh.status === 'paid' ? await listLoaderFiles() : [],
      });

      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({
        ok: true,
        status: fresh.status === 'paid' ? 'confirmed' : fresh.status,
        orderStatus: fresh.status,
        txHash: fresh.txHash,
        confirmations: fresh.confirmations,
        order: fresh.status === 'paid'
          ? {
              orderId: fresh.orderId,
              invoiceNumber: fresh.invoiceNumber,
              method: fresh.paymentMethodLabel,
              total: fmt(fresh.totalEur / CURRENCIES.EUR.rate, fresh.currency),
              items: sanitized.items,
              downloads: sanitized.downloads,
              invoicePdfUrl: sanitized.invoicePdfUrl,
              txHash: fresh.txHash,
            }
          : sanitized,
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Order status check failed.') }));
    }
  }

  // 3. Invoice PDF Download (STRICT IDOR CHECK — owner or admin only)
  const invoicePdfMatch = pathname.match(/^\/api\/orders\/([A-Z0-9-]+)\/invoice\.pdf$/i);
  if (invoicePdfMatch && req.method === 'GET') {
    const orderId = invoicePdfMatch[1].toUpperCase();
    const ord = await orderStore.getOrder(orderId);
    const { sid } = getSession(req, res);
    const user = await getAuthUser(req, res).catch(() => null);
    if (!ord || !orderStore.canAccessOrder(ord, { user, sessionId: sid })) {
      res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: 'Invoice not found.' }));
    }
    const pdf = sec.generateInvoicePdf(ord);
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${ord.invoiceNumber}.pdf"`,
      'Cache-Control': 'no-store',
    });
    return res.end(pdf);
  }

  // 4. Signed, Expiring, Single-User Private Digital Download (RE-CHECKS logged-in user + ownership + status === 'paid')
  const dlMatch = pathname.match(/^\/api\/downloads\/([A-Za-z0-9._-]+)$/);
  if (dlMatch && req.method === 'GET') {
    const ver = sec.verifyDownloadToken(dlMatch[1]);
    if (!ver.ok) {
      res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: ver.error }));
    }
    const user = await getAuthUser(req, res).catch(() => null);
    const { sid } = getSession(req, res);
    const ord = await orderStore.getOrder(ver.orderId);
    if (!ord) {
      res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: 'Order not found.' }));
    }
    // Enforce logged-in user for user-owned orders + strict ownership match + token user binding
    const callerId = user ? user.id : '';
    const isAdmin = Boolean(user && ['ADMIN', 'STAFF'].includes(user.role));
    if (!isAdmin) {
      if (ord.userId && (!user || user.id !== ord.userId)) {
        res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ ok: false, error: 'You are not authorized to download this file.' }));
      }
      if (!ord.userId && (!sid || !sec.timingSafeEq(sid, ord.sessionId || ''))) {
        res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ ok: false, error: 'You are not authorized to download this file.' }));
      }
      if (ver.userId && !sec.timingSafeEq(ver.userId, callerId || sid || '')) {
        res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ ok: false, error: 'Download token does not belong to this session.' }));
      }
    }
    if (ord.status !== 'paid') {
      res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: `Download denied: order status is '${ord.status}', payment required.` }));
    }

    const download = await shopStorage.get('loaders', path.basename(ver.file));
    if (!download.ok || !download.body) {
      res.writeHead(download.status === 404 ? 404 : 502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: 'Download unavailable.' }));
    }
    await orderStore.appendAuditLog({
      actor: callerId || `guest:${sid}`,
      action: 'download.served',
      orderId: ord.orderId,
      file: path.basename(ver.file),
      ip: adminHandler.getClientIp(req),
    });
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${path.basename(ver.file)}"`,
      'Cache-Control': 'no-store',
    });
    return pipeline(Readable.fromWeb(download.body), res);
  }

  // 4.5. Live Stripe Hosted Checkout Creation (Card / Apple Pay / Google Pay)
  if (pathname === '/api/stripe/create-checkout' && req.method === 'POST') {
    try {
      if (!stripeClient || !STRIPE_WEBHOOK_SECRET) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Card payments are temporarily unavailable.' }));
      }
      const ip = adminHandler.getClientIp(req);
      const rl = sec.checkRateLimit(`checkout:${ip}`, 20, 10 * 60 * 1000);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(rl.retryAfterSec) });
        return res.end(JSON.stringify({ ok: false, error: 'Too many checkout requests.' }));
      }
      const csrf = sec.verifyCsrf(req, cookies);
      if (!csrf.ok) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: csrf.reason }));
      }

      const { sid, currency } = getSession(req, res);
      const items = await orderStore.loadCart(sid);
      const user = await getAuthUser(req, res).catch(() => null);
      const body = await readBody(req);
      const { email, promoCode } = JSON.parse(body.toString('utf8') || '{}');

      if (!items.length) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Your cart is empty.' }));
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Please enter a valid email address.' }));
      }
      if (user && user.isBanned) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Your account is suspended.' }));
      }

      const resolvedCheck = orderStore.resolveAuthoritativeItems(items);
      if (!resolvedCheck.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: resolvedCheck.error }));
      }
      const previewSubEur = Math.round(resolvedCheck.items.reduce((s, it) => s + it.lineTotalEur, 0) * 100) / 100;

      let promoDisc = 0;
      let appliedCoupon = '';
      if (promoCode && String(promoCode).trim()) {
        const cRes = await adminHandler.sbAnonRpc('core_validate_coupon', {
          p_code: String(promoCode).trim(),
          p_subtotal_eur: previewSubEur,
          p_email: String(email).trim(),
          p_routes: resolvedCheck.items.map((i) => i.route),
        });
        if (cRes.ok && cRes.data && cRes.data.valid) {
          promoDisc = parseFloat(cRes.data.discount_eur) || 0;
          appliedCoupon = cRes.data.code || String(promoCode).trim().toUpperCase();
        }
      }

      const created = await orderStore.createPendingOrder({
        cartItems: items,
        email: String(email).trim(),
        username: user?.username || String(email).trim().split('@')[0] || 'Guest',
        userId: user?.id || null,
        sessionId: sid,
        currency,
        paymentMethod: 'stripe',
        paymentMethodLabel: 'Card / Apple Pay / Google Pay (Stripe)',
        couponCode: appliedCoupon,
        couponDiscountEur: promoDisc,
        cryptoDiscountPct: 0,
        clientIp: ip,
      });
      if (!created.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: created.error }));
      }

      const ord = created.order;
      if (cookies.sc_ref) await affiliateStore.attachOrderRef(ord.orderId, cookies.sc_ref).catch(() => {});
      const amountCents = Math.round(Number(ord.totalEur) * 100);
      if (!Number.isFinite(amountCents) || amountCents < 50) {
        await orderStore.updateOrderStatus(ord.orderId, 'cancelled', { actor: 'system', note: 'Amount below Stripe €0.50 minimum' });
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Order total must be at least €0.50 for card checkout.' }));
      }

      const baseOrigin = getPublicOrigin(req);

      const totalQty = ord.items.reduce((s, it) => s + (Number(it.qty) || 1), 0);
      const session = await stripeClient.checkout.sessions.create({
        mode: 'payment',
        customer_email: ord.email,
        client_reference_id: ord.orderId,
        metadata: {
          orderId: ord.orderId,
          invoiceNumber: ord.invoiceNumber,
          email: ord.email,
        },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'eur',
              unit_amount: amountCents,
              product_data: {
                name: `SlickCheats Order #${ord.orderId}`,
                description: `Digital Store Order (${totalQty} ${totalQty === 1 ? 'item' : 'items'}) · Invoice ${ord.invoiceNumber}`,
              },
            },
          },
        ],
        success_url: `${baseOrigin}/invoice/${encodeURIComponent(ord.orderId)}?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseOrigin}/store/cart/?canceled=1`,
      });

      const totalFormatted = fmt(ord.totalEur / CURRENCIES.EUR.rate, ord.currency);
      sendOrderWebhook('pending', {
        orderId: ord.orderId,
        username: ord.username,
        email: ord.email,
        userId: ord.userId,
        methodLabel: ord.paymentMethodLabel,
        subEur: ord.subEur,
        discEur: ord.discEur,
        coupon: ord.coupon,
        totalEur: ord.totalEur,
        totalFormatted,
        items: ord.items,
        clientIp: ip,
        extraField: { name: 'Stripe Session', value: `\`${session.id}\``, inline: false },
      }).catch(() => {});

      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({
        ok: true,
        url: session.url,
        sessionId: session.id,
        orderId: ord.orderId,
        invoiceUrl: `/invoice/${encodeURIComponent(ord.orderId)}`,
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Could not start Stripe Checkout.') }));
    }
  }

  // 4.6. Official Stripe Webhook Endpoint (Raw-Body Signature Verified, Fail-Closed, Idempotent)
  if (pathname === '/api/webhooks/stripe' && req.method === 'POST') {
    try {
      if (!stripeClient || !STRIPE_WEBHOOK_SECRET) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Stripe webhook secret is not configured.' }));
      }
      const ip = adminHandler.getClientIp(req);
      const rl = sec.checkRateLimit(`webhook:${ip}`, 200, 60 * 1000);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Rate limit exceeded.' }));
      }
      const rawBody = await readBody(req, 512 * 1024);
      const sig = req.headers['stripe-signature'];
      if (!sig) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Missing stripe-signature header.' }));
      }

      let event;
      try {
        event = stripeClient.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET);
      } catch {
        await orderStore.appendAuditLog({ actor: 'stripe-webhook', action: 'stripe.webhook_rejected', ip });
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Invalid Stripe webhook signature.' }));
      }

      const obj = (event.data && event.data.object) || {};
      const orderId = String((obj.metadata && obj.metadata.orderId) || obj.client_reference_id || '').trim().toUpperCase();
      if (!orderId) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, ignored: true }));
      }

      const eventId = `stripe:${event.id}`;
      if (await orderStore.isWebhookProcessed(eventId)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, duplicate: true }));
      }

      if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type) && obj.payment_status === 'paid') {
        const fin = await verifyAndFulfillStripeSession(orderId, obj.id);
        if (!fin.ok && fin.status !== 404) {
          res.writeHead(fin.status || 400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, error: fin.error }));
        }
      } else if (event.type === 'checkout.session.expired') {
        const ord = await orderStore.getOrder(orderId);
        if (ord && ord.status === 'pending' && ord.paymentMethod === 'stripe') {
          await orderStore.updateOrderStatus(orderId, 'expired', { actor: 'stripe-webhook', note: `Stripe session ${obj.id} expired` });
        }
      }

      await orderStore.claimWebhookEvent(eventId, orderId);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, received: true }));
    } catch {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'Stripe settlement temporarily unavailable.' }));
    }
  }

  // 5. Verified Payment Provider Webhook (HMAC-SHA256 + Timestamp + Amount/Currency/OrderId Check + Idempotency)
  if (pathname === '/api/webhooks/payment' && req.method === 'POST') {
    try {
      const ip = adminHandler.getClientIp(req);
      const rl = sec.checkRateLimit(`webhook:${ip}`, 120, 60 * 1000);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Rate limit exceeded.' }));
      }
      const rawBody = await readBody(req, 256 * 1024);
      const sigVer = sec.verifyWebhookSignature(
        rawBody,
        req.headers['x-webhook-signature'],
        req.headers['x-webhook-timestamp'],
        process.env.PAYMENT_WEBHOOK_SECRET || ''
      );
      if (!sigVer.ok) {
        await orderStore.appendAuditLog({ actor: 'webhook', action: 'webhook.rejected', reason: sigVer.error, ip });
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: sigVer.error }));
      }

      const payload = JSON.parse(rawBody.toString('utf8') || '{}');
      const eventId = String(payload.eventId || '').trim();
      const eventKey = `provider:${eventId}`;
      const orderId = String(payload.orderId || '').trim().toUpperCase();
      const amountEur = Number(payload.amountEur);
      const currency = String(payload.currency || '').toUpperCase();
      const txHash = payload.txHash ? String(payload.txHash) : null;

      if (!eventId || !orderId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'eventId and orderId are required.' }));
      }
      if (await orderStore.isWebhookProcessed(eventKey)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, duplicate: true, message: 'Event already processed.' }));
      }

      const ord = await orderStore.getOrder(orderId);
      if (!ord) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Order not found.' }));
      }
      if (ord.paymentMethod !== 'provider') {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Order is not assigned to this payment provider.' }));
      }
      if (!['pending', 'paid'].includes(ord.status)) {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: `Order cannot be paid from status '${ord.status}'.` }));
      }
      if (!Number.isFinite(amountEur) || amountEur !== ord.totalEur || currency !== 'EUR') {
        await orderStore.appendAuditLog({ actor: 'webhook', action: 'webhook.amount_mismatch', orderId, expected: ord.totalEur, got: amountEur, currency, ip });
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Amount or currency mismatch.' }));
      }

      const fin = await finalizePaidOrder(orderId, {
        actor: 'payment-webhook',
        source: `webhook:${eventId}`,
        txHash,
        coin: 'EUR',
        amountReceived: amountEur,
        note: `Verified provider webhook ${eventId}`,
      });
      if (!fin.ok) {
        res.writeHead(fin.status || 400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: fin.error }));
      }

      await orderStore.claimWebhookEvent(eventKey, orderId);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, orderId, status: 'paid', alreadyPaid: Boolean(fin.alreadyPaid) }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Invalid webhook payload.') }));
    }
  }

  // Block any normal user attempt to mutate order status via API
  if (pathname.match(/^\/api\/orders\/[^/]+\/(?:status|pay|paid|complete)$/i) && req.method !== 'GET') {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, error: 'Order status can only be changed by verified payment confirmation or an administrator.' }));
  }

  // 6. Legacy /api/checkout/pending -> blocked from unlocking anything
  if (pathname === '/api/checkout/pending' && req.method === 'POST') {
    res.writeHead(410, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, error: 'Use /api/crypto/create-invoice or /api/checkout/complete (balance).' }));
  }

  // 7. Account Balance Checkout ONLY (Card is under maintenance; Crypto CANNOT be completed from frontend!)
  if (pathname === '/api/checkout/complete' && req.method === 'POST') {
    try {
      const ip = adminHandler.getClientIp(req);
      const rl = sec.checkRateLimit(`checkout:${ip}`, 20, 10 * 60 * 1000);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(rl.retryAfterSec) });
        return res.end(JSON.stringify({ ok: false, error: 'Too many checkout requests.' }));
      }
      const csrf = sec.verifyCsrf(req, cookies);
      if (!csrf.ok) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: csrf.reason }));
      }

      const { sid, currency } = getSession(req, res);
      const items = await orderStore.loadCart(sid);
      const user = await getAuthUser(req, res).catch(() => null);
      const body = await readBody(req);
      const { email, method, promoCode } = JSON.parse(body.toString('utf8') || '{}');

      if (!items.length) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Your cart is empty.' }));
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Please enter a valid email address.' }));
      }

      const payMethod = String(method || '').toLowerCase();
      if (payMethod === 'card') {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Card payments are currently under maintenance. Please use Crypto or Account Balance.' }));
      }
      if (payMethod !== 'balance') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Frontend cannot mark external payments as paid. Use /api/crypto/create-invoice.' }));
      }
      if (!user || !user._token) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Sign in to pay with Account Balance.' }));
      }
      if (user.isBanned) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Your account is suspended.' }));
      }
      const balanceLock = await orderStore.acquireBalanceLock(user.id);
      if (!balanceLock) {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Another balance checkout is already in progress. Please wait.' }));
      }
      try {

      const resolvedCheck = orderStore.resolveAuthoritativeItems(items);
      if (!resolvedCheck.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: resolvedCheck.error }));
      }
      let ord = await orderStore.getPendingBalanceOrder(user.id);
      if (ord) {
        const cartContents = (lines) => JSON.stringify(lines.map(({ id, qty }) => [id, qty]).sort());
        if (cartContents(resolvedCheck.items) !== cartContents(ord.items)) {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            ok: false, orderId: ord.orderId, error: 'An earlier balance checkout is pending. Restore that cart or contact support.',
          }));
        }
      } else {
        const previewSubEur = Math.round(resolvedCheck.items.reduce((s, it) => s + it.lineTotalEur, 0) * 100) / 100;

        let promoDisc = 0;
        let appliedCoupon = '';
        if (promoCode && String(promoCode).trim()) {
          const cRes = await adminHandler.sbAnonRpc('core_validate_coupon', {
            p_code: String(promoCode).trim(),
            p_subtotal_eur: previewSubEur,
            p_email: String(email).trim(),
            p_routes: resolvedCheck.items.map((i) => i.route),
          });
          if (cRes.ok && cRes.data && cRes.data.valid) {
            promoDisc = parseFloat(cRes.data.discount_eur) || 0;
            appliedCoupon = cRes.data.code || String(promoCode).trim().toUpperCase();
          }
        }

        const created = await orderStore.createPendingOrder({
          cartItems: items,
          email: String(email).trim(),
          username: user.username,
          userId: user.id,
          sessionId: sid,
          currency,
          paymentMethod: 'balance',
          paymentMethodLabel: 'Account Balance',
          couponCode: appliedCoupon,
          couponDiscountEur: promoDisc,
          cryptoDiscountPct: 0,
          clientIp: ip,
        });
        if (!created.ok) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, error: created.error }));
        }

        ord = created.order;
        if (cookies.sc_ref) await affiliateStore.attachOrderRef(ord.orderId, cookies.sc_ref).catch(() => {});
        if ((user.balance || 0) < ord.totalEur) {
          await orderStore.updateOrderStatus(ord.orderId, 'cancelled', { actor: 'system', note: 'Insufficient balance' });
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            ok: false,
            error: `Insufficient balance (€${(user.balance || 0).toFixed(2)} available, €${ord.totalEur.toFixed(2)} required).`,
          }));
        }
      }

      const paidRes = await settleOrder(ord.orderId, {
        actor: user.id,
        source: 'account-balance',
        note: 'Settled atomically via Postgres balance RPC',
      });
      if (!paidRes.ok) {
        if (paidRes.declined) {
          await orderStore.updateOrderStatus(ord.orderId, 'cancelled', { actor: 'system', note: 'Balance settlement declined' });
        }
        res.writeHead(paidRes.status, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, orderId: ord.orderId, error: paidRes.error }));
      }
      const newBalance = paidRes.newBalance ?? user.balance;
      const paidOrd = paidRes.order;
      const totalFormatted = fmt(paidOrd.totalEur / CURRENCIES.EUR.rate, paidOrd.currency);
      sendOrderWebhook('completed', {
        orderId: paidOrd.orderId,
        username: paidOrd.username,
        email: paidOrd.email,
        userId: paidOrd.userId,
        methodLabel: 'Account Balance',
        subEur: paidOrd.subEur,
        discEur: paidOrd.discEur,
        coupon: paidOrd.coupon,
        totalEur: paidOrd.totalEur,
        totalFormatted,
        items: paidOrd.deliveredItems,
        clientIp: ip,
        extraField: { name: 'Remaining Balance', value: `€${newBalance.toFixed(2)}`, inline: true },
      }).catch(() => {});


      const sanitized = orderStore.sanitizeOrderForCustomer(paidOrd, {
        includeDownloadLinks: true,
        loaderFiles: await listLoaderFiles(),
      });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({
        ok: true,
        orderId: paidOrd.orderId,
        invoiceNumber: paidOrd.invoiceNumber,
        method: 'Account Balance',
        total: totalFormatted,
        newBalance,
        items: sanitized.items,
        downloads: sanitized.downloads,
        invoicePdfUrl: sanitized.invoicePdfUrl,
        storage: 'postgres',
      }));
      } finally { await orderStore.releaseBalanceLock(user.id, balanceLock); }
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Checkout failed.') }));
    }
  }

  // Self-service free balance topup DISABLED (security fix: prevents arbitrary balance minting)
  if (pathname === '/api/account/topup' && req.method === 'POST') {
    res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: false, error: 'Self-service balance top-up is disabled. Use verified Crypto checkout or contact an admin.' }));
  }

  if (pathname === '/api/account/update' && req.method === 'POST') {
    try {
      const csrf = sec.verifyCsrf(req, cookies);
      if (!csrf.ok) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: csrf.reason }));
      }
      const user = await getAuthUser(req, res);
      if (!user || !user._token) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
      }
      const body = await readBody(req);
      const { username, password } = JSON.parse(body.toString('utf8') || '{}');
      const nextName = String(username || user.username).trim().slice(0, 32);
      const patch = { data: { username: nextName } };
      if (password !== undefined && password !== '') {
        if (String(password).length < 8) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, error: 'Password must be at least 8 characters.' }));
        }
        patch.password = String(password);
      }
      const upd = await sbAuth('/auth/v1/user', {
        method: 'PUT',
        token: user._token,
        body: patch,
      });
      if (!upd.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Account update failed.' }));
      }
      sbRest('/rpc/core_update_profile', {
        method: 'POST',
        token: user._token,
        body: { p_username: nextName },
      }).catch(() => {});
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, username: nextName }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: sec.safeErrorMessage(err, 'Update failed.') }));
    }
  }

  
  // Dedicated Custom Invoice URL (/invoice/ORD-...) — owner or admin only
  const invPageMatch = pathname.match(/^\/invoice\/([A-Z0-9-]+)\/?$/i);
  if (invPageMatch && req.method === 'GET') {
    const orderId = invPageMatch[1].toUpperCase();
    let ord = await orderStore.getOrder(orderId);
    const { sid, currency } = getSession(req, res);
    const user = await getAuthUser(req, res).catch(() => null);
    if (!ord || !orderStore.canAccessOrder(ord, { user, sessionId: sid })) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('<!doctype html><html><body style="background:#0a0b10;color:#f4f5f8;font-family:Inter,system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;"><div style="text-align:center;"><h2>Invoice not found</h2><p style="color:#8a8a91;">Sign in to the account that created this order, or return to the store.</p><a href="/account/?tab=orders" style="color:#4da3ff;">Go to My Orders →</a></div></body></html>');
    }
    const stripeSessionId = query && query.session_id ? String(query.session_id).trim() : '';
    if (stripeSessionId && ord.status === 'pending' && ord.paymentMethod === 'stripe') {
      const fin = await verifyAndFulfillStripeSession(orderId, stripeSessionId).catch(() => null);
      if (fin && fin.ok && fin.order) ord = fin.order;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(await renderInvoicePage(ord, currency));
  }

  if ((pathname === '/account/' || pathname === '/account' || pathname === '/account/licenses/' || pathname === '/account/licenses') && req.method === 'GET') {
    const user = await getAuthUser(req, res).catch(() => null);
    if (!user) {
      res.writeHead(302, { Location: '/login/?next=/account/' });
      return res.end();
    }
    const { currency } = getSession(req, res);
    const tab = pathname.includes('licenses') ? 'keys' : (query.tab || 'orders');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(await renderAccountPage(user, tab, currency));
  }

  // 1. Dynamic API & Storefront interactive endpoints
  if (pathname === '/api/online') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ count: 22 }));
  }

  if (pathname === '/api/cart/clear' && req.method === 'POST') {
    const csrf = sec.verifyCsrf(req, cookies);
    if (!csrf.ok) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: csrf.reason }));
    }
    const { sid } = getSession(req, res);
    await orderStore.updateCart(sid, (items) => { items.length = 0; });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (pathname === '/api/cart-state') {
    const { sid, currency } = getSession(req, res);
    const items = await orderStore.loadCart(sid);
    const count = items.reduce((s, i) => s + i.qty, 0);
    const subtotalUsd = items.reduce((s, i) => s + i.unitUsd * i.qty, 0);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ count, subtotalUsd, currency }));
  }

  if (pathname === '/store/' && query.do === 'searchIndex') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(searchIndex));
  }

  if (pathname === '/store/' && query.do === 'drawer') {
    const { sid, currency } = getSession(req, res);
    const items = await orderStore.loadCart(sid);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(renderCartDrawer(items, currency));
  }

  if (pathname === '/store/cart/' && query.do === 'quantities' && req.method === 'POST') {
    const csrf = sec.verifyCsrf(req, cookies);
    if (!csrf.ok) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: csrf.reason }));
    }
    const { sid } = getSession(req, res);
    const body = await readBody(req);
    const fields = parseFormBody(body, req.headers['content-type'] || '');
    await orderStore.updateCart(sid, (items) => {
      for (const [k, v] of Object.entries(fields)) {
        const m = k.match(/^item\[(.+)\]$/);
        if (!m) continue;
        const id = m[1];
        const rawQty = parseInt(v, 10);
        const qty = Number.isFinite(rawQty) ? Math.min(20, rawQty) : 0;
        const idx = items.findIndex((i) => i.id === id);
        if (idx !== -1) {
          if (qty <= 0) items.splice(idx, 1);
          else items[idx].qty = qty;
        }
      }
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (pathname === '/store/cart/' && req.method === 'GET') {
    const { sid, currency } = getSession(req, res);
    const items = await orderStore.loadCart(sid);
    const user = await getAuthUser(req, res).catch(() => null);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(renderCheckoutPage(items, currency, user));
  }

  if (req.method === 'POST' && (query.do === 'buy' || pathname.startsWith('/store/'))) {
    const { sid, currency } = getSession(req, res);
    const body = await readBody(req);
    const fields = parseFormBody(body, req.headers['content-type'] || '');
    const route = pathname.endsWith('/') ? pathname : pathname + '/';
    const prod = catalog[route];

    if (!prod) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, error: 'Product not found.' }));
    }
    const qty = Math.min(20, Math.max(1, parseInt(fields.quantity || '1', 10) || 1));
    const vid = String(fields.variant || Object.keys(prod.variants)[0] || 'default');
    const variant = prod.variants[vid];
    if (!variant || !(Number(variant.price) > 0)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'Invalid product variant.' }));
    }
    const baseRate = (CURRENCIES[prod.currency] || CURRENCIES.USD).rate;
    const unitUsd = Number(variant.price) / baseRate;

    const items = await orderStore.updateCart(sid, (items) => {
      const lineId = `${route}::${vid}`;
      const existing = items.find((i) => i.id === lineId);
      if (existing) existing.qty = Math.min(20, existing.qty + qty);
      else {
        items.push({
          id: lineId,
          route,
          title: prod.title,
          image: prod.image,
          variantLabel: variant.label,
          unitUsd,
          qty,
        });
      }

      // Add any checked add-ons
      const addonIds = Array.isArray(fields['addons[]']) ? fields['addons[]'] : (fields['addons[]'] ? [fields['addons[]']] : []);
      for (const aid of addonIds) {
        const ad = prod.addons && prod.addons[String(aid)];
        if (!ad) continue;
        const planId = String(fields[`addon_plan[${aid}]`] || '');
        const plan = (ad.plans && ad.plans[planId]) || { label: 'Add-on', price: ad.price };
        const adPrice = Number(plan.price || ad.price || 0);
        if (!(adPrice > 0)) continue;
        const adUsd = adPrice / baseRate;
        const adLineId = `${route}::addon::${aid}::${planId}`;
        const exAd = items.find((i) => i.id === adLineId);
        if (exAd) exAd.qty = Math.min(20, exAd.qty + qty);
        else {
          items.push({
            id: adLineId,
            route,
            title: ad.name,
            image: prod.image,
            variantLabel: plan.label,
            unitUsd: adUsd,
            qty,
          });
        }
      }
    });
    const totalCount = items.reduce((s, i) => s + i.qty, 0);
    if ((req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ count: totalCount, bag: renderCartDrawer(items, currency) }));
    }
    res.writeHead(302, { Location: '/store/cart/' });
    return res.end();
  }

  if (pathname === '/locale/' && req.method === 'POST') {
    const body = await readBody(req);
    const fields = parseFormBody(body, req.headers['content-type'] || '');
    const cur = CURRENCIES[fields.locale_currency] ? fields.locale_currency : 'EUR';
    sec.appendCookie(res, sec.buildCookie('hydro_currency', cur, { req, httpOnly: false, sameSite: 'Lax', maxAge: 31536000 }));
    res.writeHead(302, { Location: sec.safeRedirect(fields.ref, '/') });
    return res.end();
  }

  // 1.5 SlickCheats v3 Ground-Up Frontend Routes (Zero Legacy HTML/CSS, 100% Backend Intact)
  if (req.method === 'GET' && !pathname.startsWith('/api/') && !pathname.startsWith('/assets/') && !pathname.startsWith('/uploads/') && !pathname.startsWith('/applications/') && !pathname.startsWith('/admin')) {
    const { currency } = getSession(req, res);
    const norm = pathname.endsWith('/') ? pathname : pathname + '/';
    let v3Html = null;

    if (norm === '/') {
      v3Html = uiV3.renderHome({ currency });
    } else if (norm === '/store/') {
      v3Html = uiV3.renderStoreCatalog({ currency });
    } else if (norm === '/status/') {
      v3Html = uiV3.renderStatusPage({ currency });
    } else if (norm === '/login/') {
      v3Html = uiV3.renderAuthPage('login', { currency });
    } else if (norm === '/register/') {
      v3Html = uiV3.renderAuthPage('register', { currency });
    } else if (norm === '/reviews/') {
      const pageNum = Number(new URL(req.url, 'http://localhost').searchParams.get('page')) || 1;
      v3Html = uiV3.renderReviewsPage({ currency, page: pageNum });
    } else if (['/dma/', '/support/', '/faq/', '/forums/', '/shipping/', '/online/'].includes(norm)) {
      v3Html = uiV3.renderSimplePage(norm.slice(1, -1), { currency });
    } else if (norm.startsWith('/agreements/')) {
      const agSlug = norm.replace(/^\/agreements\/|\/$/g, '') || 'terms-of-service';
      v3Html = uiV3.renderSimplePage(agSlug, { currency });
    } else if (norm.startsWith('/store/')) {
      const parts = norm.replace(/^\/store\/|\/$/g, '').split('/').filter(Boolean);
      if (parts.length === 1 && parts[0] !== 'cart') {
        v3Html = uiV3.renderGamePage(parts[0], { currency });
      } else if (parts.length === 2) {
        v3Html = uiV3.renderProductPage(norm, { currency });
      }
    }

    if (v3Html) {
      const origin = getPublicOrigin(req);
      v3Html = v3Html.replace(/__OG_ORIGIN__/g, () => esc(origin)).replace(/__OG_URL__/g, () => esc(origin + norm));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(v3Html);
    }
  }

  // The bucket is private. Only the media prefix is served without a signed token.
  const mediaMatch = pathname.match(/^\/uploads\/media\/([a-zA-Z0-9][a-zA-Z0-9._-]{0,255})$/);
  if (mediaMatch && req.method === 'GET') {
    const media = await shopStorage.get('media', mediaMatch[1]);
    if (media.ok && media.body) {
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(mediaMatch[1]).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=3600',
      });
      return pipeline(Readable.fromWeb(media.body), res);
    }
    if (media.status !== 404) {
      res.writeHead(502);
      return res.end();
    }
  }

  // 2. Hardened Static File Resolution (blocks .env, data/, lib/, Discord/, supabase/, uploads/loaders/, server.js, traversal)
  const staticCheck = sec.isSafeStaticPath(ROOT, pathname);
  if (!staticCheck.safe) {
    res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: false, error: 'Forbidden.' }));
  }

  let filePath = staticCheck.resolved;
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  } else if (!fs.existsSync(filePath) && fs.existsSync(filePath + '/index.html')) {
    filePath = path.join(filePath, 'index.html');
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const relative = path.relative(fs.realpathSync(ROOT), fs.realpathSync(filePath));
    const realPathCheck = sec.isSafeStaticPath(ROOT, relative);
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep) || !realPathCheck.safe) {
      res.writeHead(403, { 'Cache-Control': 'no-store' });
      return res.end();
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    return fs.createReadStream(filePath).pipe(res);
  }

  // Fallback for routes like /discord/ or /account/licenses/
  res.writeHead(302, { Location: '/' });
  res.end();
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('[HTTP] Request failed:', err.name);
    if (res.headersSent) return res.destroy();
    res.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: false, error: 'Internal server error.' }));
  });
});

let cryptoPollBusy = false;
async function pollPendingCryptoInvoices() {
  if (cryptoPollBusy) return;
  cryptoPollBusy = true;
  try {
    const pending = await orderStore.listPendingCryptoOrders(20);
    for (const ord of pending) {
      if (!ord.crypto || !ord.crypto.address || !ord.crypto.expectedAmount) continue;
      const check = await cryptoPay.checkBlockchainPayment(
        {
          coin: ord.crypto.coin,
          address: ord.crypto.address,
          expectedAmount: ord.crypto.expectedAmount,
          createdAt: ord.createdAt,
        },
        { isTxHashUsed: (h) => orderStore.isTxHashUsed(h, ord.orderId) }
      );
      if (!check.found) continue;
      await orderStore.updateCryptoProgress(ord.orderId, { txHash: check.txHash, confirmations: check.confirmations || 0 });
      if (check.confirmed && check.paymentState !== 'underpaid') {
        const noteStr = check.paymentState === 'overpaid'
          ? `Background verified (${ord.crypto.network}, ${check.confirmations} confs, overpaid by ${check.overpayment} ${ord.crypto.coin})`
          : `Background verified (${ord.crypto.network}, ${check.confirmations} confirmations)`;
        await finalizePaidOrder(ord.orderId, {
          actor: 'blockchain-poller',
          source: `blockchain:${ord.crypto.coin}`,
          txHash: check.txHash,
          coin: ord.crypto.coin,
          amountReceived: check.receivedAmount,
          note: noteStr,
        });
      }
    }
  } catch (err) {
    console.error('[Crypto poller]', err && (err.code || err.message || err.name));
  } finally {
    cryptoPollBusy = false;
  }
}

const host = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
Promise.all([dbCtx.query('SELECT 1 FROM shop_runtime.invoices LIMIT 0'), affiliateStore.ensureSchema(), refreshCatalog({ fresh: true })]).then(() => {
  server.listen(PORT, host, () => {
    console.log(`SlickCheats listening on ${host}:${PORT}`);
    const pollTimer = setInterval(pollPendingCryptoInvoices, 20_000);
    pollTimer.unref?.();
  });
}).catch((error) => {
  console.error('[Startup] Supabase connection or shop_runtime migration unavailable:', error.code || error.name);
  process.exit(1);
});
