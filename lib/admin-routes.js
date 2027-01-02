'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { buildWelcomeEmail, buildOrderCompletedEmail } = require('./email-templates');
const eonReseller = require('./eon-reseller');
const pwfAuth = require('./pwf-auth');

// Derive AES-256-GCM key from server secret (falls back deterministically to Supabase URL + key)
function getEncKey() {
  const seed = process.env.ADMIN_ENCRYPTION_KEY
    || `${process.env.SUPABASE_URL || 'coreshop'}:${process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || 'local'}`;
  return crypto.createHash('sha256').update(seed).digest();
}

function encryptSecret(plain) {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function maskSecret(val) {
  if (!val) return '';
  if (String(val).startsWith('enc:v1:')) return '•••••••••••• (saved)';
  const s = String(val);
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || '127.0.0.1';
}

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
  return true;
}

function getDeepSeekApiKey() {
  return String(process.env.DEEPSEEK_API_KEY || '').trim();
}

function createAdminHandler(deps) {
  const {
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
    completeOrderManualSupport,
    shopStorage,
    sendTransactionalEmail,
    parseCookies,
    reviewStore,
  } = deps;

  async function sbAnonRpc(rpcName, body) {
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${rpcName}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUB_KEY,
        Authorization: `Bearer ${SUPABASE_PUB_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body || {}),
    });
    const text = await resp.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
    return { ok: resp.ok, status: resp.status, data };
  }

  async function requireAdmin(req, res, { adminOnly = false } = {}) {
    const user = await getAuthUser(req, res).catch(() => null);
    if (!user || !user._token) {
      sendJson(res, 401, { ok: false, error: 'Authentication required.' });
      return null;
    }
    if (user.isBanned) {
      sendJson(res, 403, { ok: false, error: `Account is banned${user.banReason ? ': ' + user.banReason : '.'}` });
      return null;
    }

    const effectiveRole = user.role || 'USER';
    user.role = effectiveRole;

    if (adminOnly && effectiveRole !== 'ADMIN') {
      sendJson(res, 403, { ok: false, error: 'ADMIN role required for this action.' });
      return null;
    }
    if (!['ADMIN', 'STAFF'].includes(effectiveRole)) {
      sendJson(res, 403, { ok: false, error: 'Admin or Staff access required.' });
      return null;
    }
    return user;
  }

  async function logAudit(user, action, targetType, targetId, details, req) {
    if (!user || !user._token) return;
    await sbRest('/audit_logs', {
      method: 'POST',
      token: user._token,
      body: {
        admin_id: user.id,
        admin_email: user.email || '',
        action,
        target_type: targetType || '',
        target_id: String(targetId || ''),
        details: details || {},
        ip_address: req ? getClientIp(req) : '',
      },
    }).catch(() => {});
  }

  async function dispatchDiscordWebhook(token, eventKey, embed) {
    try {
      const st = await sbRest('/store_settings?id=eq.1&select=discord_webhook_url,webhook_events,store_name', { token });
      if (!st.ok || !Array.isArray(st.data) || !st.data[0]) return { sent: false, reason: 'no_settings' };
      const cfg = st.data[0];
      const url = (cfg.discord_webhook_url || '').trim();
      if (!url || !/^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\//i.test(url)) {
        return { sent: false, reason: 'invalid_url' };
      }
      const events = cfg.webhook_events || {};
      if (eventKey !== 'test' && events[eventKey] === false) {
        return { sent: false, reason: 'disabled' };
      }
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cfg.store_name || 'SlickCheats',
          embeds: [{
            color: 0x4da3ff,
            timestamp: new Date().toISOString(),
            ...embed,
          }],
        }),
      });
      return { sent: resp.ok, status: resp.status };
    } catch (err) {
      return { sent: false, error: err.message };
    }
  }

  async function handle(req, res, pathname, query) {
    // ------------------------------------------------------------------------
    // PUBLIC STOREFRONT & DEVELOPER REST APIs
    // ------------------------------------------------------------------------
    if (pathname === '/api/store/settings/public' && req.method === 'GET') {
      const r = await sbAnonRpc('core_public_store_settings', {});
      if (r.ok && r.data) return sendJson(res, 200, { ok: true, settings: r.data });
      return sendJson(res, 200, {
        ok: true,
        settings: {
          store_name: 'SlickCheats',
          maintenance_mode: false,
          announcement_enabled: true,
        },
      });
    }

    // Public Live Product Stock & Software Status (reflects real key pool, Eon Reseller & PwfAuth live delivery)
    if (pathname === '/api/store/live-status' && req.method === 'GET') {
      const r = await sbAnonRpc('core_public_live_catalog', {});
      if (r.ok && Array.isArray(r.data)) {
        const eonActive = eonReseller.isConfigured();
        const pwfActive = pwfAuth.isConfigured();
        const products = r.data.map((p) => {
          if (eonActive && eonReseller.isEonProduct(p)) {
            const tiers = Array.isArray(p.tiers)
              ? p.tiers.map((t) => eonReseller.mapVariantToEonType(t.label)
                ? { ...t, available_stock: Math.max(99, Number(t.available_stock) || 0), delivery_source: 'eon_reseller' }
                : t)
              : p.tiers;
            return {
              ...p,
              status: p.status === 'Out of Stock' ? 'Active' : p.status,
              available_stock: Math.max(99, Number(p.available_stock) || 0),
              delivery_source: 'eon_reseller',
              tiers,
            };
          }
          if (pwfActive && pwfAuth.isPwfProduct(p)) {
            const tiers = Array.isArray(p.tiers)
              ? p.tiers.map((t) => pwfAuth.mapVariantToPwfPlan(t.label)
                ? { ...t, available_stock: Math.max(99, Number(t.available_stock) || 0), delivery_source: 'pwf_auth' }
                : t)
              : p.tiers;
            return {
              ...p,
              status: p.status === 'Out of Stock' ? 'Active' : p.status,
              available_stock: Math.max(99, Number(p.available_stock) || 0),
              delivery_source: 'pwf_auth',
              tiers,
            };
          }
          return p;
        });
        return sendJson(res, 200, { ok: true, source: 'db', products });
      }
      return sendJson(res, 200, { ok: true, source: 'fallback', products: [] });
    }

    // ------------------------------------------------------------------------
    // CUSTOMER SUPPORT TICKETS APIs (/api/tickets/* — authenticated Supabase user)
    // ------------------------------------------------------------------------
    if (pathname === '/api/tickets') {
      const user = await getAuthUser(req, res).catch(() => null);
      if (!user || !user._token) return sendJson(res, 401, { ok: false, error: 'Please sign in to access support tickets.' });
      if (user.isBanned) return sendJson(res, 403, { ok: false, error: 'Account is banned.' });
      const uTok = user._token;

      if (req.method === 'GET') {
        const [tR, oR] = await Promise.all([
          sbRest(`/support_tickets?user_id=eq.${user.id}&order=updated_at.desc&select=*`, { token: uTok }),
          sbRest(`/orders?user_id=eq.${user.id}&order=created_at.desc&limit=25&select=id,total_eur,created_at`, { token: uTok }),
        ]);
        if (!tR.ok) {
          return sendJson(res, 200, { ok: true, schemaMissing: true, tickets: [], orders: oR.data || [], unreadCount: 0 });
        }
        const tickets = Array.isArray(tR.data) ? tR.data : [];
        const unreadCount = tickets.filter((t) => t.unread_by_user && t.status !== 'Closed').length;
        return sendJson(res, 200, {
          ok: true,
          tickets,
          orders: Array.isArray(oR.data) ? oR.data : [],
          unreadCount,
        });
      }

      if (req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const subject = String(body.subject || '').trim().slice(0, 140);
        const message = String(body.message || '').trim().slice(0, 4000);
        const category = String(body.category || 'General Support').trim().slice(0, 60);
        const orderId = String(body.order_id || '').trim().slice(0, 64);
        if (!subject || !message) {
          return sendJson(res, 400, { ok: false, error: 'Subject and message are required.' });
        }

        const tCreate = await sbRest('/support_tickets', {
          method: 'POST',
          token: uTok,
          prefer: 'return=representation',
          body: {
            user_id: user.id,
            user_email: user.email || '',
            username: user.username || (user.email || '').split('@')[0] || 'User',
            subject,
            category,
            priority: category.toLowerCase().includes('order') || category.toLowerCase().includes('billing') ? 'High' : 'Normal',
            status: 'Open',
            order_id: orderId,
            ip_address: getClientIp(req),
            last_message_preview: message.slice(0, 140),
            last_reply_by: 'user',
            unread_by_user: false,
            unread_by_staff: true,
          },
        });
        if (!tCreate.ok || !tCreate.data?.[0]) {
          return sendJson(res, tCreate.status || 500, {
            ok: false,
            error: tCreate.data?.message || 'Could not create ticket. Make sure admin_schema.sql has been run in Supabase.',
          });
        }
        const ticket = tCreate.data[0];

        const mCreate = await sbRest('/ticket_messages', {
          method: 'POST',
          token: uTok,
          prefer: 'return=representation',
          body: {
            ticket_id: ticket.id,
            sender_id: user.id,
            sender_email: user.email || '',
            sender_name: user.username || (user.email || '').split('@')[0] || 'User',
            sender_role: 'USER',
            body: message,
            is_internal: false,
          },
        });
        return sendJson(res, 200, { ok: true, ticket, initialMessage: mCreate.data?.[0] || null });
      }
    }

    const userTicketMatch = pathname.match(/^\/api\/tickets\/([a-f0-9-]+)(?:\/(reply|close))?$/i);
    if (userTicketMatch) {
      const user = await getAuthUser(req, res).catch(() => null);
      if (!user || !user._token) return sendJson(res, 401, { ok: false, error: 'Sign in required.' });
      if (user.isBanned) return sendJson(res, 403, { ok: false, error: 'Account is banned.' });
      const uTok = user._token;
      const ticketId = userTicketMatch[1];
      const subAction = userTicketMatch[2] || '';

      if (!subAction && req.method === 'GET') {
        const [tR, mR] = await Promise.all([
          sbRest(`/support_tickets?id=eq.${ticketId}&user_id=eq.${user.id}&select=*`, { token: uTok }),
          sbRest(`/ticket_messages?ticket_id=eq.${ticketId}&is_internal=eq.false&order=created_at.asc&select=*`, { token: uTok }),
        ]);
        const ticket = tR.data?.[0];
        if (!ticket) return sendJson(res, 404, { ok: false, error: 'Ticket not found.' });
        if (ticket.unread_by_user) {
          sbRest(`/support_tickets?id=eq.${ticketId}&user_id=eq.${user.id}`, {
            method: 'PATCH',
            token: uTok,
            body: { unread_by_user: false },
          }).catch(() => {});
          ticket.unread_by_user = false;
        }
        return sendJson(res, 200, { ok: true, ticket, messages: Array.isArray(mR.data) ? mR.data : [] });
      }

      if (subAction === 'reply' && req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const text = String(body.message || '').trim().slice(0, 4000);
        if (!text) return sendJson(res, 400, { ok: false, error: 'Message cannot be empty.' });

        const tCheck = await sbRest(`/support_tickets?id=eq.${ticketId}&user_id=eq.${user.id}&select=id,status`, { token: uTok });
        if (!tCheck.data?.[0]) return sendJson(res, 404, { ok: false, error: 'Ticket not found.' });

        const mR = await sbRest('/ticket_messages', {
          method: 'POST',
          token: uTok,
          prefer: 'return=representation',
          body: {
            ticket_id: ticketId,
            sender_id: user.id,
            sender_email: user.email || '',
            sender_name: user.username || (user.email || '').split('@')[0] || 'User',
            sender_role: 'USER',
            body: text,
            is_internal: false,
          },
        });
        if (!mR.ok) return sendJson(res, mR.status, { ok: false, error: mR.data?.message || 'Could not send message.' });

        await sbRest(`/support_tickets?id=eq.${ticketId}&user_id=eq.${user.id}`, {
          method: 'PATCH',
          token: uTok,
          body: {
            status: 'Open',
            last_message_preview: text.slice(0, 140),
            last_reply_by: 'user',
            unread_by_staff: true,
            unread_by_user: false,
            closed_at: null,
            updated_at: new Date().toISOString(),
          },
        });
        return sendJson(res, 200, { ok: true, message: mR.data?.[0] });
      }

      if (subAction === 'close' && req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const reopen = Boolean(body.reopen);
        const nextStatus = reopen ? 'Open' : 'Closed';
        const actorName = user.username || (user.email || '').split('@')[0] || 'User';
        const sysText = reopen
          ? `[SYSTEM] Ticket reopened by ${actorName}`
          : `[SYSTEM] Ticket marked as Resolved & Closed by ${actorName}`;

        const r = await sbRest(`/support_tickets?id=eq.${ticketId}&user_id=eq.${user.id}`, {
          method: 'PATCH',
          token: uTok,
          prefer: 'return=representation',
          body: {
            status: nextStatus,
            closed_at: reopen ? null : new Date().toISOString(),
            last_message_preview: sysText.replace('[SYSTEM] ', '').slice(0, 140),
            unread_by_staff: reopen,
            updated_at: new Date().toISOString(),
          },
        });
        if (!r.ok || !r.data?.[0]) return sendJson(res, 404, { ok: false, error: 'Could not update ticket.' });

        const sysR = await sbRest('/ticket_messages', {
          method: 'POST',
          token: uTok,
          prefer: 'return=representation',
          body: {
            ticket_id: ticketId,
            sender_id: user.id,
            sender_email: user.email || '',
            sender_name: actorName,
            sender_role: 'USER',
            body: sysText,
            is_internal: false,
          },
        });
        return sendJson(res, 200, { ok: true, ticket: r.data[0], systemMessage: sysR.data?.[0] || null });
      }
    }

    if (pathname === '/api/coupons/validate' && req.method === 'POST') {
      const body = await readBody(req);
      const { code, subtotalEur, email, routes } = JSON.parse(body.toString('utf8') || '{}');
      const r = await sbAnonRpc('core_validate_coupon', {
        p_code: String(code || ''),
        p_subtotal_eur: parseFloat(subtotalEur) || 0,
        p_email: String(email || ''),
        p_routes: Array.isArray(routes) ? routes : [],
      });
      if (r.ok && r.data) return sendJson(res, 200, r.data);
      return sendJson(res, 200, { valid: false, error: 'Invalid or inactive coupon code.' });
    }

    // External Developer REST API: POST /api/v1/verify-license
    if (pathname === '/api/v1/verify-license') {
      if (req.method !== 'POST') {
        return sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST with header x-api-key and JSON body {"license_key":"..."}.' });
      }
      const rawKey = req.headers['x-api-key'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!rawKey) return sendJson(res, 401, { ok: false, error: 'Missing x-api-key header.' });
      const hash = crypto.createHash('sha256').update(String(rawKey).trim()).digest('hex');
      const body = await readBody(req);
      const { license_key } = JSON.parse(body.toString('utf8') || '{}');
      if (!license_key) return sendJson(res, 400, { ok: false, error: 'license_key is required.' });
      const r = await sbAnonRpc('core_dev_verify_license', { p_key_hash: hash, p_license_key: String(license_key) });
      if (!r.ok || !r.data) return sendJson(res, 500, { ok: false, error: 'Verification service unavailable (run admin_schema.sql).' });
      if (!r.data.authorized) return sendJson(res, 401, { ok: false, error: r.data.error || 'Unauthorized API key' });
      return sendJson(res, 200, { ok: true, ...r.data });
    }

    // External Developer REST API: GET /api/v1/products/status
    if (pathname === '/api/v1/products/status') {
      if (req.method !== 'GET') {
        return sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET with header x-api-key.' });
      }
      const rawKey = req.headers['x-api-key'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!rawKey) return sendJson(res, 401, { ok: false, error: 'Missing x-api-key header.' });
      const hash = crypto.createHash('sha256').update(String(rawKey).trim()).digest('hex');
      const r = await sbAnonRpc('core_dev_product_statuses', { p_key_hash: hash });
      if (!r.ok || !r.data) return sendJson(res, 500, { ok: false, error: 'Status service unavailable (run admin_schema.sql).' });
      if (!r.data.authorized) return sendJson(res, 401, { ok: false, error: r.data.error || 'Unauthorized API key' });
      return sendJson(res, 200, { ok: true, products: r.data.products || [] });
    }

    // ------------------------------------------------------------------------
    // PROTECTED ADMIN UI ENTRY: GET /admin and any /admin/* sub-route
    // (e.g. /admin/products, /admin/products/new, /admin/products/<id>/edit)
    // ------------------------------------------------------------------------
    if (pathname === '/admin' || pathname.startsWith('/admin/')) {
      const user = await getAuthUser(req, res).catch(() => null);
      if (!user) {
        const nextUrl = pathname === '/admin' ? '/admin/' : pathname;
        res.writeHead(302, { Location: `/login/?next=${encodeURIComponent(nextUrl)}` });
        res.end();
        return true;
      }

      const role = user.role || 'USER';
      if (user.isBanned || !['ADMIN', 'STAFF'].includes(role)) {
        const safeEmail = String(user.email || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const safeRole = String(role || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>403 Forbidden - SlickCheats Admin</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0a0c;color:#f4f3ef;font-family:Inter,system-ui,sans-serif}.box{max-width:440px;padding:32px;border-radius:20px;background:#111114;border:1px solid rgba(255,255,255,.08);text-align:center}h1{margin:0 0 8px;font-size:26px}p{color:#8a8a91;font-size:14px;margin:0 0 20px}a{display:inline-block;padding:11px 20px;border-radius:12px;background:#4da3ff;color:#06101f;font-weight:700;text-decoration:none}</style></head><body><div class="box"><h1>403 · Access Denied</h1><p>Signed in as <strong>${safeEmail}</strong> (role: <code>${safeRole}</code>). Admin or Staff permissions are required to access this panel.</p><a href="/">Back to SlickCheats</a></div></body></html>`);
        return true;
      }
      const htmlPath = path.join(ROOT, 'admin', 'index.html');
      if (fs.existsSync(htmlPath)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        fs.createReadStream(htmlPath).pipe(res);
        return true;
      }
      sendJson(res, 404, { ok: false, error: 'Admin UI missing' });
      return true;
    }

    if (!pathname.startsWith('/api/admin/')) return false;

    // ------------------------------------------------------------------------
    // ALL /api/admin/* ROUTES PROTECTED BY RBAC + RATE LIMIT + CSRF MIDDLEWARE
    // ------------------------------------------------------------------------
    const admin = await requireAdmin(req, res);
    if (!admin) return true;
    const token = admin._token;

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const ip = getClientIp(req);
      const rl = sec.checkRateLimit(`admin:${admin.id}:${ip}`, 60, 60 * 1000);
      if (!rl.allowed) {
        return sendJson(res, 429, { ok: false, error: 'Admin rate limit exceeded. Slow down.' });
      }
      const csrf = sec.verifyCsrf(req, parseCookies(req));
      if (!csrf.ok) {
        return sendJson(res, 403, { ok: false, error: csrf.reason });
      }
    }

    // 1. OVERVIEW ANALYTICS
    if (pathname === '/api/admin/overview' && req.method === 'GET') {
      const [ordR, profR, prodR, tierR, keyR, auditR, catR, tktR] = await Promise.all([
        sbRest('/orders?order=created_at.desc&select=*&limit=500', { token }),
        sbRest('/profiles?order=created_at.desc&select=id,username,email,role,balance,is_banned,created_at&limit=500', { token }),
        sbRest('/products?order=display_order.asc,name.asc&select=id,name,slug,status,software_status,thumbnail_url', { token }),
        sbRest('/product_tiers?select=id,product_id,label,price_eur', { token }),
        sbRest('/license_keys?select=id,product_id,tier_id,status', { token }),
        sbRest('/audit_logs?order=created_at.desc&limit=20&select=*', { token }),
        sbRest('/categories?select=id', { token }),
        sbRest('/support_tickets?select=id,status,unread_by_staff', { token }),
      ]);

      const schemaReady = prodR.ok && keyR.ok && auditR.ok;
      const openTickets = Array.isArray(tktR.data) ? tktR.data.filter((t) => t.status !== 'Closed').length : 0;
      const unreadTickets = Array.isArray(tktR.data) ? tktR.data.filter((t) => t.unread_by_staff && t.status !== 'Closed').length : 0;
      const orders = Array.isArray(ordR.data) ? ordR.data : [];
      const profiles = Array.isArray(profR.data) ? profR.data : [];
      const products = Array.isArray(prodR.data) ? prodR.data : [];
      const tiers = Array.isArray(tierR.data) ? tierR.data : [];
      const keys = Array.isArray(keyR.data) ? keyR.data : [];
      const audits = Array.isArray(auditR.data) ? auditR.data : [];

      const now = Date.now();
      const dayMs = 86400000;
      const startToday = new Date();
      startToday.setHours(0, 0, 0, 0);

      let revToday = 0, rev7d = 0, rev30d = 0, revAll = 0;
      const dailyMap = new Map();
      for (let i = 29; i >= 0; i--) {
        const d = new Date(now - i * dayMs);
        const k = d.toISOString().slice(0, 10);
        dailyMap.set(k, { date: k, revenue: 0, orders: 0 });
      }

      for (const o of orders) {
        if (o.payment_status === 'Refunded' || o.payment_status === 'Failed') continue;
        const amt = parseFloat(o.total_eur) || 0;
        const ts = o.created_at ? new Date(o.created_at).getTime() : 0;
        revAll += amt;
        if (ts >= startToday.getTime()) revToday += amt;
        if (ts >= now - 7 * dayMs) rev7d += amt;
        if (ts >= now - 30 * dayMs) rev30d += amt;
        const dk = o.created_at ? o.created_at.slice(0, 10) : '';
        if (dailyMap.has(dk)) {
          const entry = dailyMap.get(dk);
          entry.revenue = Math.round((entry.revenue + amt) * 100) / 100;
          entry.orders += 1;
        }
      }

      // Compute low-stock alerts (< 5 available keys per product)
      const availByProd = new Map();
      const totalByProd = new Map();
      for (const k of keys) {
        totalByProd.set(k.product_id, (totalByProd.get(k.product_id) || 0) + 1);
        if (k.status === 'Available') {
          availByProd.set(k.product_id, (availByProd.get(k.product_id) || 0) + 1);
        }
      }

      const lowStock = products
        .filter((p) => p.status === 'Active')
        .map((p) => ({
          id: p.id,
          name: p.name,
          status: p.software_status,
          available: availByProd.get(p.id) || 0,
          total: totalByProd.get(p.id) || 0,
        }))
        .filter((p) => p.available < 5)
        .sort((a, b) => a.available - b.available);

      return sendJson(res, 200, {
        ok: true,
        schemaReady,
        needsSeed: schemaReady && (Array.isArray(catR.data) ? catR.data.length === 0 : false),
        admin: { id: admin.id, email: admin.email, username: admin.username, role: admin.role },
        kpis: {
          revenue: {
            today: Math.round(revToday * 100) / 100,
            d7: Math.round(rev7d * 100) / 100,
            d30: Math.round(rev30d * 100) / 100,
            allTime: Math.round(revAll * 100) / 100,
          },
          totalOrders: orders.length,
          activeCustomers: profiles.filter((p) => !p.is_banned).length,
          totalUsers: profiles.length,
          totalProducts: products.length,
          totalTiers: tiers.length,
          availableKeys: keys.filter((k) => k.status === 'Available').length,
          lowStockCount: lowStock.length,
          openTickets,
          unreadTickets,
        },
        lowStock: lowStock.slice(0, 12),
        chartSeries: Array.from(dailyMap.values()),
        recentOrders: orders.slice(0, 10),
        recentAudit: audits,
      });
    }

    // 2. ONE-CLICK CATALOG SEEDER (imports real 17 categories + 63 products + pricing tiers into Supabase)
    if (pathname === '/api/admin/seed-catalog' && req.method === 'POST') {
      const si = JSON.parse(fs.readFileSync(path.join(ROOT, 'api', 'searchIndex.json'), 'utf8'));
      const catFile = JSON.parse(fs.readFileSync(path.join(ROOT, 'api', 'products-catalog.json'), 'utf8'));

      // Upsert categories
      const games = si.games || [];
      const catSlugToId = new Map();
      let catsCreated = 0;

      for (let i = 0; i < games.length; i++) {
        const g = games[i];
        const slug = slugify(g.u ? g.u.replace(/^\/store\/|\/$/g, '') : g.n);
        const r = await sbRest('/categories?on_conflict=slug', {
          method: 'POST',
          token,
          prefer: 'resolution=merge-duplicates,return=representation',
          body: {
            name: g.n,
            slug,
            image_url: g.i || '',
            display_order: i,
          },
        });
        if (r.ok && Array.isArray(r.data) && r.data[0]) {
          catSlugToId.set(slug, r.data[0].id);
          catsCreated++;
        }
      }

      // Ensure DMA category exists too
      if (!catSlugToId.has('dma')) {
        const r = await sbRest('/categories?on_conflict=slug', {
          method: 'POST',
          token,
          prefer: 'resolution=merge-duplicates,return=representation',
          body: { name: 'DMA Hardware', slug: 'dma', icon: 'cpu', badge: 'Hardware', display_order: games.length },
        });
        if (r.ok && Array.isArray(r.data) && r.data[0]) catSlugToId.set('dma', r.data[0].id);
      }

      // Upsert products & tiers
      let prodsCreated = 0;
      let tiersCreated = 0;
      const entries = Object.entries(catFile);

      for (let i = 0; i < entries.length; i++) {
        const [route, p] = entries[i];
        const parts = route.replace(/^\/|\/$/g, '').split('/');
        const catSlug = parts[1] || 'other';
        const prodSlug = parts[2] || slugify(p.title);
        const catId = catSlugToId.get(catSlug) || null;

        const pr = await sbRest('/products?on_conflict=slug', {
          method: 'POST',
          token,
          prefer: 'resolution=merge-duplicates,return=representation',
          body: {
            category_id: catId,
            name: p.title,
            slug: prodSlug,
            route,
            thumbnail_url: p.image || '',
            status: 'Active',
            software_status: 'Undetected',
            display_order: i,
          },
        });
        if (pr.ok && Array.isArray(pr.data) && pr.data[0]) {
          prodsCreated++;
          const prodId = pr.data[0].id;
          // Check existing tiers so we don't duplicate on re-seed
          const existingT = await sbRest(`/product_tiers?product_id=eq.${prodId}&select=id`, { token });
          if (existingT.ok && Array.isArray(existingT.data) && existingT.data.length === 0) {
            const baseRate = (CURRENCIES[p.currency] || CURRENCIES.USD).rate;
            const variants = Object.values(p.variants || {});
            const tierPayload = variants.map((v, idx) => ({
              product_id: prodId,
              external_id: String(v.id || idx),
              label: v.label || 'Standard',
              price_eur: Math.round(((parseFloat(v.price) || 0) / baseRate) * CURRENCIES.EUR.rate * 100) / 100,
              display_order: idx,
            }));
            if (tierPayload.length) {
              const tr = await sbRest('/product_tiers', { method: 'POST', token, body: tierPayload });
              if (tr.ok) tiersCreated += tierPayload.length;
            }
          }
        }
      }

      const result = { catsCreated, prodsCreated, tiersCreated };
      await logAudit(admin, 'catalog.seed', 'catalog', 'all', result, req);
      return sendJson(res, 200, { ok: true, ...result });
    }

    // 3. CATEGORIES CRUD
    if (pathname === '/api/admin/categories') {
      if (req.method === 'GET') {
        const r = await sbRest('/categories?order=display_order.asc,name.asc&select=*', { token });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Failed to load categories.' });
        return sendJson(res, 200, { ok: true, categories: r.data || [] });
      }
      if (req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        if (!body.name) return sendJson(res, 400, { ok: false, error: 'Category name is required.' });
        const payload = {
          name: String(body.name).trim(),
          slug: slugify(body.slug || body.name),
          icon: String(body.icon || 'gamepad'),
          badge: String(body.badge || ''),
          image_url: String(body.image_url || ''),
          display_order: parseInt(body.display_order, 10) || 0,
        };
        const r = await sbRest('/categories', { method: 'POST', token, prefer: 'return=representation', body: payload });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Could not create category.' });
        await logAudit(admin, 'category.create', 'category', r.data?.[0]?.id, payload, req);
        return sendJson(res, 200, { ok: true, category: r.data?.[0] });
      }
    }

    const catIdMatch = pathname.match(/^\/api\/admin\/categories\/([a-f0-9-]+)$/i);
    if (catIdMatch) {
      const id = catIdMatch[1];
      if (req.method === 'PUT') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const patch = {
          name: String(body.name || '').trim(),
          slug: slugify(body.slug || body.name),
          icon: String(body.icon || 'gamepad'),
          badge: String(body.badge || ''),
          image_url: String(body.image_url || ''),
          display_order: parseInt(body.display_order, 10) || 0,
          updated_at: new Date().toISOString(),
        };
        const r = await sbRest(`/categories?id=eq.${id}`, { method: 'PATCH', token, prefer: 'return=representation', body: patch });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Update failed.' });
        await logAudit(admin, 'category.update', 'category', id, patch, req);
        return sendJson(res, 200, { ok: true, category: r.data?.[0] });
      }
      if (req.method === 'DELETE') {
        const r = await sbRest(`/categories?id=eq.${id}`, { method: 'DELETE', token });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Delete failed.' });
        await logAudit(admin, 'category.delete', 'category', id, {}, req);
        return sendJson(res, 200, { ok: true });
      }
    }

    // 4. PRODUCTS & PRICING TIERS CRUD
    if (pathname === '/api/admin/products') {
      if (req.method === 'GET') {
        const [pR, tR, kR, cR] = await Promise.all([
          sbRest('/products?order=display_order.asc,name.asc&select=*', { token }),
          sbRest('/product_tiers?order=display_order.asc,price_eur.asc&select=*', { token }),
          sbRest('/license_keys?select=product_id,tier_id,status', { token }),
          sbRest('/categories?order=display_order.asc,name.asc&select=id,name,slug', { token }),
        ]);
        if (!pR.ok) return sendJson(res, pR.status, { ok: false, error: pR.data?.message || 'Failed to load products.' });
        const tiersByProd = new Map();
        const stockByTier = new Map();
        const stockByProd = new Map();
        for (const k of (kR.data || [])) {
          if (k.status === 'Available') {
            stockByProd.set(k.product_id, (stockByProd.get(k.product_id) || 0) + 1);
            if (k.tier_id) stockByTier.set(k.tier_id, (stockByTier.get(k.tier_id) || 0) + 1);
          }
        }
        for (const t of (tR.data || [])) {
          const list = tiersByProd.get(t.product_id) || [];
          list.push({ ...t, available_stock: stockByTier.get(t.id) || 0 });
          tiersByProd.set(t.product_id, list);
        }
        const catMap = new Map((cR.data || []).map((c) => [c.id, c]));
        const items = (pR.data || []).map((p) => {
          const avail = stockByProd.get(p.id) || 0;
          const liveListing = (p.status === 'Active' && avail === 0) ? 'Out of Stock' : p.status;
          return {
            ...p,
            live_status: liveListing,
            category_name: catMap.get(p.category_id)?.name || 'Uncategorized',
            available_stock: avail,
            tiers: tiersByProd.get(p.id) || [],
          };
        });
        return sendJson(res, 200, { ok: true, products: items, categories: cR.data || [] });
      }

      if (req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        if (!body.name) return sendJson(res, 400, { ok: false, error: 'Product name is required.' });
        const slug = slugify(body.slug || body.name);
        let catSlug = 'general';
        if (body.category_id) {
          const catR = await sbRest(`/categories?id=eq.${encodeURIComponent(body.category_id)}&select=slug`, { token });
          if (catR.ok && catR.data?.[0]?.slug) catSlug = slugify(catR.data[0].slug);
        }
        const rawRoute = String(body.route || '').trim();
        const validRoute = /^\/store\/[^/]+\/[^/]+\/$/.test(rawRoute) ? rawRoute : `/store/${catSlug}/${slug}/`;
        const payload = {
          category_id: body.category_id || null,
          name: String(body.name).trim(),
          slug,
          route: validRoute,
          description: String(body.description || ''),
          status: body.status || 'Active',
          software_status: body.software_status || 'Undetected',
          thumbnail_url: String(body.thumbnail_url || ''),
          gallery_urls: Array.isArray(body.gallery_urls) ? body.gallery_urls.filter(Boolean) : [],
          youtube_url: String(body.youtube_url || ''),
          loader_url: String(body.loader_url || ''),
          loader_filename: String(body.loader_filename || ''),
          display_order: parseInt(body.display_order, 10) || 0,
        };
        const r = await sbRest('/products', { method: 'POST', token, prefer: 'return=representation', body: payload });
        if (!r.ok || !r.data?.[0]) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Could not create product.' });
        const prod = r.data[0];

        if (Array.isArray(body.tiers) && body.tiers.length) {
          const tRows = body.tiers.filter((t) => t.label).map((t, idx) => ({
            product_id: prod.id,
            label: String(t.label).trim(),
            price_eur: Math.max(0, parseFloat(t.price_eur) || 0),
            display_order: idx,
          }));
          if (tRows.length) await sbRest('/product_tiers', { method: 'POST', token, body: tRows });
        }

        await logAudit(admin, 'product.create', 'product', prod.id, { name: prod.name, tiers: (body.tiers || []).length }, req);
        return sendJson(res, 200, { ok: true, product: prod });
      }
    }

    const prodIdMatch = pathname.match(/^\/api\/admin\/products\/([a-f0-9-]+)$/i);
    if (prodIdMatch) {
      const id = prodIdMatch[1];
      if (req.method === 'GET') {
        const [pR, tR, kR, cR] = await Promise.all([
          sbRest(`/products?id=eq.${id}&select=*`, { token }),
          sbRest(`/product_tiers?product_id=eq.${id}&order=display_order.asc&select=*`, { token }),
          sbRest(`/license_keys?product_id=eq.${id}&status=eq.Available&select=tier_id`, { token }),
          sbRest('/categories?order=display_order.asc&select=id,name,slug', { token }),
        ]);
        if (!pR.ok) return sendJson(res, pR.status, { ok: false, error: pR.data?.message || 'Failed to load product.' });
        const prod = pR.data?.[0];
        if (!prod) return sendJson(res, 404, { ok: false, error: 'Product not found.' });
        const stockByTier = new Map();
        for (const k of (kR.data || [])) {
          const tk = k.tier_id || '__none__';
          stockByTier.set(tk, (stockByTier.get(tk) || 0) + 1);
        }
        const tiers = (tR.data || []).map((t) => ({ ...t, available_stock: stockByTier.get(t.id) || 0 }));
        const available_stock = (kR.data || []).length;
        return sendJson(res, 200, {
          ok: true,
          product: { ...prod, tiers, available_stock },
          categories: cR.data || [],
        });
      }
      if (req.method === 'PUT') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const oldR = await sbRest(`/products?id=eq.${id}&select=name,software_status,route,category_id`, { token });
        const oldProd = oldR.data?.[0];
        const nextSlug = slugify(body.slug || body.name || oldProd?.name || 'product');
        let nextRoute = String(body.route || '').trim();
        if (!/^\/store\/[^/]+\/[^/]+\/$/.test(nextRoute)) {
          if (oldProd?.route && /^\/store\/[^/]+\/[^/]+\/$/.test(oldProd.route)) {
            nextRoute = oldProd.route;
          } else {
            let catSlug = 'general';
            const cid = body.category_id || oldProd?.category_id;
            if (cid) {
              const catR = await sbRest(`/categories?id=eq.${encodeURIComponent(cid)}&select=slug`, { token });
              if (catR.ok && catR.data?.[0]?.slug) catSlug = slugify(catR.data[0].slug);
            }
            nextRoute = `/store/${catSlug}/${nextSlug}/`;
          }
        }

        const patch = {
          category_id: body.category_id || null,
          name: String(body.name || '').trim(),
          slug: nextSlug,
          route: nextRoute,
          description: String(body.description || ''),
          status: body.status || 'Active',
          software_status: body.software_status || 'Undetected',
          thumbnail_url: String(body.thumbnail_url || ''),
          gallery_urls: Array.isArray(body.gallery_urls) ? body.gallery_urls.filter(Boolean) : [],
          youtube_url: String(body.youtube_url || ''),
          loader_url: String(body.loader_url || ''),
          loader_filename: String(body.loader_filename || ''),
          display_order: parseInt(body.display_order, 10) || 0,
          updated_at: new Date().toISOString(),
        };
        const r = await sbRest(`/products?id=eq.${id}`, { method: 'PATCH', token, prefer: 'return=representation', body: patch });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Update failed.' });

        // Sync pricing tiers: update existing by id, insert new, delete removed
        if (Array.isArray(body.tiers)) {
          const curT = await sbRest(`/product_tiers?product_id=eq.${id}&select=id`, { token });
          const curIds = new Set((curT.data || []).map((t) => t.id));
          const keptIds = new Set();
          for (let i = 0; i < body.tiers.length; i++) {
            const t = body.tiers[i];
            if (!t.label) continue;
            if (t.id && curIds.has(t.id)) {
              keptIds.add(t.id);
              await sbRest(`/product_tiers?id=eq.${t.id}`, {
                method: 'PATCH',
                token,
                body: { label: String(t.label).trim(), price_eur: Math.max(0, parseFloat(t.price_eur) || 0), display_order: i },
              });
            } else {
              await sbRest('/product_tiers', {
                method: 'POST',
                token,
                body: { product_id: id, label: String(t.label).trim(), price_eur: Math.max(0, parseFloat(t.price_eur) || 0), display_order: i },
              });
            }
          }
          for (const cid of curIds) {
            if (!keptIds.has(cid)) {
              await sbRest(`/product_tiers?id=eq.${cid}`, { method: 'DELETE', token });
            }
          }
        }

        if (oldProd && oldProd.software_status !== patch.software_status) {
          dispatchDiscordWebhook(token, 'status_change', {
            title: `Status Update: ${patch.name}`,
            description: `Software status changed from **${oldProd.software_status}** → **${patch.software_status}**`,
            color: patch.software_status === 'Undetected' ? 0x34d399 : (patch.software_status === 'Risky' ? 0xe8563d : 0x4da3ff),
          }).catch(() => {});
        }

        await logAudit(admin, 'product.update', 'product', id, { name: patch.name, status: patch.status, software_status: patch.software_status }, req);
        return sendJson(res, 200, { ok: true, product: r.data?.[0] });
      }
      if (req.method === 'DELETE') {
        const r = await sbRest(`/products?id=eq.${id}`, { method: 'DELETE', token });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Delete failed.' });
        await logAudit(admin, 'product.delete', 'product', id, {}, req);
        return sendJson(res, 200, { ok: true });
      }
    }

    // FILE UPLOAD FOR LOADERS / MEDIA (JSON base64 -> uploads/loaders/ [PRIVATE] or uploads/media/)
    if (pathname === '/api/admin/upload' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req, 36 * 1024 * 1024)).toString('utf8') || '{}');
      const { filename, dataBase64, folder } = body;
      if (!filename || !dataBase64) return sendJson(res, 400, { ok: false, error: 'filename and dataBase64 are required.' });
      const cleanFolder = folder === 'media' ? 'media' : 'loaders';
      const ext = path.extname(String(filename)).toLowerCase();
      const allowedMedia = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
      const allowedLoaders = new Set(['.zip', '.exe', '.rar', '.7z', '.pdf']);
      const allowSet = cleanFolder === 'media' ? allowedMedia : allowedLoaders;
      if (!allowSet.has(ext)) {
        return sendJson(res, 400, { ok: false, error: `File extension '${ext || 'none'}' is not permitted for ${cleanFolder}.` });
      }
      const safeName = `${crypto.randomUUID()}_${path.basename(String(filename)).slice(-160).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const raw = String(dataBase64).replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(raw, 'base64');
      if (buf.length > 25 * 1024 * 1024) return sendJson(res, 413, { ok: false, error: 'File too large (max 25MB).' });
      const mime = cleanFolder === 'media'
        ? ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' })[ext]
        : 'application/octet-stream';
      await shopStorage.put(cleanFolder, safeName, buf, mime);
      const urlPath = cleanFolder === 'media' ? `/uploads/media/${safeName}` : `private://loaders/${safeName}`;
      await logAudit(admin, 'file.upload', cleanFolder, safeName, { size: buf.length, url: urlPath }, req);
      return sendJson(res, 200, { ok: true, url: urlPath, filename: safeName, private: cleanFolder === 'loaders', size: buf.length });
    }

    // 5. LICENSE KEY INVENTORY POOL
    if (pathname === '/api/admin/keys' && req.method === 'GET') {
      const statusFilter = query.status ? `&status=eq.${encodeURIComponent(query.status)}` : '';
      const prodFilter = query.product_id ? `&product_id=eq.${encodeURIComponent(query.product_id)}` : '';
      const [kR, pR, tR] = await Promise.all([
        sbRest(`/license_keys?order=created_at.desc&limit=500${statusFilter}${prodFilter}&select=*`, { token }),
        sbRest('/products?order=name.asc&select=id,name', { token }),
        sbRest('/product_tiers?order=display_order.asc&select=id,product_id,label,price_eur', { token }),
      ]);
      if (!kR.ok) return sendJson(res, kR.status, { ok: false, error: kR.data?.message || 'Failed to load keys.' });
      const pMap = new Map((pR.data || []).map((p) => [p.id, p.name]));
      const tMap = new Map((tR.data || []).map((t) => [t.id, t.label]));
      let keys = (kR.data || []).map((k) => ({
        ...k,
        product_name: pMap.get(k.product_id) || 'Unknown',
        tier_label: tMap.get(k.tier_id) || 'Any tier',
      }));
      if (query.q) {
        const q = String(query.q).toLowerCase();
        keys = keys.filter((k) =>
          k.key_value.toLowerCase().includes(q)
          || (k.buyer_email || '').toLowerCase().includes(q)
          || (k.order_id || '').toLowerCase().includes(q)
          || k.product_name.toLowerCase().includes(q)
        );
      }
      return sendJson(res, 200, { ok: true, keys, products: pR.data || [], tiers: tR.data || [] });
    }

    if (pathname === '/api/admin/keys/import' && req.method === 'POST') {
      let body;
      try {
        body = JSON.parse((await readBody(req)).toString('utf8'));
      } catch {
        return sendJson(res, 400, { ok: false, error: 'Invalid key import request.' });
      }
      const { product_id, tier_id, raw_keys } = body || {};
      const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
      if (typeof product_id !== 'string' || !uuid.test(product_id)
        || (tier_id != null && tier_id !== '' && (typeof tier_id !== 'string' || !uuid.test(tier_id)))
        || typeof raw_keys !== 'string') {
        return sendJson(res, 400, { ok: false, error: 'Select a valid product and enter license keys.' });
      }

      const entries = raw_keys.split(/[\r\n,;]+/).map((key) => key.trim()).filter(Boolean);
      if (!entries.length || entries.length > 500 || entries.some((key) => key.length > 512)) {
        return sendJson(res, 400, { ok: false, error: 'Enter 1 to 500 license keys, up to 512 characters each.' });
      }
      if (entries.some((key) => /^STAGING-/i.test(key))) {
        return sendJson(res, 400, { ok: false, error: 'Staging test keys cannot be imported as live stock.' });
      }

      const selection = tier_id
        ? `/product_tiers?id=eq.${tier_id}&product_id=eq.${product_id}&select=id`
        : `/products?id=eq.${product_id}&select=id`;
      const match = await sbRest(selection, { token });
      if (!match.ok) return sendJson(res, 502, { ok: false, error: 'Unable to verify the selected stock pool.' });
      if (!match.data?.length) {
        return sendJson(res, 400, { ok: false, error: 'The selected product or tier does not exist.' });
      }

      const rows = [...new Set(entries)].map((key) => ({
        product_id,
        tier_id: tier_id || null,
        key_value: key,
        status: 'Available',
      }));
      const r = await sbRest('/license_keys?on_conflict=key_value&select=id', {
        method: 'POST',
        token,
        prefer: 'resolution=ignore-duplicates,return=representation',
        body: rows,
      });
      if (!r.ok || !Array.isArray(r.data)) {
        return sendJson(res, 502, { ok: false, error: 'The key import could not be confirmed. Retry safely with the same keys.' });
      }

      const counts = { submitted: entries.length, inserted: r.data.length, skipped: entries.length - r.data.length };
      await logAudit(admin, 'keys.import', 'product', product_id, { tier_id: tier_id || null, ...counts }, req);
      return sendJson(res, 200, { ok: true, ...counts });
    }

    const keyIdMatch = pathname.match(/^\/api\/admin\/keys\/([a-f0-9-]+)$/i);
    if (keyIdMatch) {
      const id = keyIdMatch[1];
      if (req.method === 'PUT') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const action = body.action;
        const curR = await sbRest(`/license_keys?id=eq.${id}&select=*`, { token });
        const cur = curR.data?.[0];
        if (!cur) return sendJson(res, 404, { ok: false, error: 'Key not found.' });

        if (action === 'revoke') {
          await sbRest(`/license_keys?id=eq.${id}`, { method: 'PATCH', token, body: { status: 'Revoked', revoked_at: new Date().toISOString(), notes: body.notes || '' } });
          await sbRest(`/user_products?license_key=eq.${encodeURIComponent(cur.key_value)}`, { method: 'PATCH', token, body: { status: 'revoked' } });
          await logAudit(admin, 'key.revoke', 'license_key', id, { key: cur.key_value, order_id: cur.order_id }, req);
          return sendJson(res, 200, { ok: true });
        }
        if (action === 'restore') {
          const nextSt = cur.order_id ? 'Sold' : 'Available';
          await sbRest(`/license_keys?id=eq.${id}`, { method: 'PATCH', token, body: { status: nextSt, revoked_at: null } });
          if (cur.order_id) {
            await sbRest(`/user_products?license_key=eq.${encodeURIComponent(cur.key_value)}`, { method: 'PATCH', token, body: { status: 'active' } });
          }
          await logAudit(admin, 'key.restore', 'license_key', id, { key: cur.key_value, status: nextSt }, req);
          return sendJson(res, 200, { ok: true });
        }
        if (action === 'replace' && body.replacement_key) {
          const newKey = String(body.replacement_key).trim();
          await sbRest(`/license_keys?id=eq.${id}`, { method: 'PATCH', token, body: { status: 'Revoked', revoked_at: new Date().toISOString(), notes: `Replaced by ${newKey}` } });
          await sbRest('/license_keys', {
            method: 'POST',
            token,
            body: {
              product_id: cur.product_id,
              tier_id: cur.tier_id,
              key_value: newKey,
              status: 'Sold',
              order_id: cur.order_id,
              buyer_email: cur.buyer_email,
              sold_at: new Date().toISOString(),
            },
          });
          if (cur.order_id) {
            await sbRest(`/user_products?license_key=eq.${encodeURIComponent(cur.key_value)}`, { method: 'PATCH', token, body: { license_key: newKey, status: 'active' } });
          }
          await logAudit(admin, 'key.replace', 'license_key', id, { old_key: cur.key_value, new_key: newKey, order_id: cur.order_id }, req);
          return sendJson(res, 200, { ok: true, newKey });
        }
        return sendJson(res, 400, { ok: false, error: 'Unknown key action.' });
      }
      if (req.method === 'DELETE') {
        const r = await sbRest(`/license_keys?id=eq.${id}`, { method: 'DELETE', token });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: 'Delete failed.' });
        await logAudit(admin, 'key.delete', 'license_key', id, {}, req);
        return sendJson(res, 200, { ok: true });
      }
    }

    // 5b. EON RESELLER LICENSE MANAGEMENT (hwid-reset / pause / unpause / delete)
    if (pathname === '/api/admin/eon/license' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const action = String(body.action || '').trim().toLowerCase();
      const licenseKey = String(body.license_key || '').trim();
      const result = await eonReseller.manageLicense(action, licenseKey);
      if (!result.ok) {
        return sendJson(res, result.status || 502, { ok: false, error: result.error, data: result.data || null });
      }
      if (action === 'delete') {
        await sbRest(`/license_keys?key_value=eq.${encodeURIComponent(licenseKey)}`, {
          method: 'PATCH',
          token,
          body: { status: 'Revoked', revoked_at: new Date().toISOString() },
        }).catch(() => {});
      }
      await logAudit(admin, `eon.license.${action}`, 'license_key', licenseKey, { action }, req);
      return sendJson(res, 200, { ok: true, action, license_key: licenseKey, data: result.data || null });
    }

    // 6. ORDERS & INVOICES MANAGEMENT (merges authoritative orderStore + Supabase orders)
    if (pathname === '/api/admin/orders' && req.method === 'GET') {
      const [oR, upR] = await Promise.all([
        sbRest('/orders?order=created_at.desc&limit=500&select=*', { token }),
        sbRest('/user_products?order=purchased_at.desc&limit=1000&select=*', { token }),
      ]);
      const itemsByOrder = new Map();
      for (const up of (upR.data || [])) {
        const list = itemsByOrder.get(up.order_id) || [];
        list.push(up);
        itemsByOrder.set(up.order_id, list);
      }

      const mergedMap = new Map();
      // Authoritative local orderStore (contains pending, paid, cancelled, refunded, expired + invoice numbers)
      for (const lo of await orderStore.listOrders()) {
        const isManualSupport = lo.status === 'paid' && Array.isArray(lo.deliveredItems)
          && lo.deliveredItems.some((it) => it && (it.manualSupportRequired || it.status === 'support_required'));
        mergedMap.set(lo.orderId, {
          id: lo.orderId,
          invoice_number: lo.invoiceNumber,
          email: lo.email,
          username: lo.username,
          user_id: lo.userId,
          payment_method: lo.paymentMethodLabel || lo.paymentMethod,
          payment_status: lo.status,
          status: lo.status,
          manual_support_required: isManualSupport,
          total_eur: lo.totalEur,
          subtotal_eur: lo.subEur,
          discount_eur: lo.discEur,
          tax_eur: lo.taxEur,
          coupon_code: lo.coupon || '',
          ip_address: lo.clientIp || '',
          tx_hash: lo.txHash || '',
          created_at: new Date(lo.createdAt).toISOString(),
          paid_at: lo.paidAt ? new Date(lo.paidAt).toISOString() : null,
          expires_at: lo.expiresAt ? new Date(lo.expiresAt).toISOString() : null,
          invoice_pdf_url: `/api/orders/${encodeURIComponent(lo.orderId)}/invoice.pdf`,
          source: 'store',
          items: (lo.status === 'paid' && lo.deliveredItems?.length ? lo.deliveredItems : lo.items).map((it) => ({
            product_name: it.title,
            variant_label: it.variantLabel || 'Standard',
            quantity: it.qty || 1,
            license_key: (it.manualSupportRequired || it.status === 'support_required')
              ? '— (Manual Discord Support Required · No Eon key issued)'
              : (it.key || '— (awaiting payment)'),
            status: (it.manualSupportRequired || it.status === 'support_required') ? 'support_required' : (it.status || lo.status),
          })),
        });
      }
      // Include historical Supabase-only orders
      if (oR.ok && Array.isArray(oR.data)) {
        for (const o of oR.data) {
          if (mergedMap.has(o.id)) continue;
          const normStatus = String(o.payment_status || 'paid').toLowerCase();
          mergedMap.set(o.id, {
            ...o,
            payment_status: normStatus,
            source: 'supabase',
            items: itemsByOrder.get(o.id) || [],
          });
        }
      }

      let orders = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      );
      if (query.status) orders = orders.filter((o) => String(o.payment_status || '').toLowerCase() === String(query.status).toLowerCase());
      if (query.method) orders = orders.filter((o) => String(o.payment_method || '').toLowerCase().includes(String(query.method).toLowerCase()));
      if (query.q) {
        const q = String(query.q).toLowerCase();
        orders = orders.filter((o) =>
          String(o.id || '').toLowerCase().includes(q)
          || String(o.invoice_number || '').toLowerCase().includes(q)
          || String(o.email || '').toLowerCase().includes(q)
          || String(o.ip_address || '').toLowerCase().includes(q)
          || (o.items || []).some((it) => String(it.license_key || '').toLowerCase().includes(q) || String(it.product_name || '').toLowerCase().includes(q))
        );
      }
      return sendJson(res, 200, { ok: true, orders });
    }

    const orderActMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/action$/i);
    if (orderActMatch && req.method === 'POST') {
      // Strictly ADMIN-only for payment confirmation, cancellation, and refunds
      if (admin.role !== 'ADMIN') {
        return sendJson(res, 403, { ok: false, error: 'ADMIN role required to modify order status.' });
      }
      const orderId = decodeURIComponent(orderActMatch[1]);
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const { action, reason, note, confirmed } = body;
      const cleanNote = String(note || reason || '').trim().slice(0, 300);

      if (action === 'request_support') {
        if (!confirmed) {
          return sendJson(res, 400, { ok: false, error: 'Explicit confirmation is required to switch an order to Request Admin Support.' });
        }
        const localOrd = await orderStore.getOrder(orderId);
        if (localOrd) {
          if (!completeOrderManualSupport) {
            return sendJson(res, 503, { ok: false, error: 'Manual support completion handler unavailable.' });
          }
          const oldStatus = localOrd.status;
          const fin = await completeOrderManualSupport(orderId, {
            actor: `admin:${admin.email}`,
            source: 'admin-request-support',
            note: cleanNote || 'Admin requested Discord support ticket (completed without Eon key)',
            isAdminOverride: true,
          });
          if (!fin.ok) return sendJson(res, fin.status || 409, { ok: false, error: fin.error });
          await logAudit(admin, 'order.request_support', 'order', orderId, {
            oldStatus,
            newStatus: 'paid',
            manualSupportRequired: true,
            note: cleanNote,
          }, req);
          return sendJson(res, 200, { ok: true, status: 'paid', manualSupportRequired: true, orderId });
        }
        return sendJson(res, 404, { ok: false, error: 'Order not found.' });
      }

      if (action === 'mark_paid' || action === 'fulfill') {
        if (!confirmed) {
          return sendJson(res, 400, { ok: false, error: 'Explicit confirmation is required to mark an order as paid.' });
        }
        const localOrd = await orderStore.getOrder(orderId);
        if (localOrd) {
          const oldStatus = localOrd.status;
          const fin = await finalizePaidOrder(orderId, {
            actor: `admin:${admin.email}`,
            source: 'admin-manual',
            note: cleanNote || 'Manually confirmed by admin',
            userToken: token,
            isAdminOverride: true,
          });
          if (!fin.ok) return sendJson(res, fin.status || 409, { ok: false, error: fin.error });
          await logAudit(admin, 'order.mark_paid', 'order', orderId, { oldStatus, newStatus: 'paid', note: cleanNote }, req);
          return sendJson(res, 200, { ok: true, status: 'paid', orderId });
        }
        // Historical Supabase-only order
        const oR = await sbRest(`/orders?id=eq.${encodeURIComponent(orderId)}&select=id,payment_status`, { token });
        const cur = oR.data?.[0];
        if (!cur) return sendJson(res, 404, { ok: false, error: 'Order not found.' });
        const curStatus = String(cur.payment_status || '').toLowerCase();
        if (curStatus !== 'pending') {
          return sendJson(res, 409, { ok: false, error: `Invalid transition: ${curStatus} -> paid is not allowed.` });
        }
        await sbRest(`/orders?id=eq.${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          token,
          body: { payment_status: 'paid', status: 'paid', fulfilled_at: new Date().toISOString() },
        });
        await sbRest(`/user_products?order_id=eq.${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          token,
          body: { status: 'active' },
        });
        await logAudit(admin, 'order.mark_paid', 'order', orderId, { oldStatus: curStatus, newStatus: 'paid', note: cleanNote }, req);
        return sendJson(res, 200, { ok: true, status: 'paid', orderId });
      }

      if (action === 'cancel') {
        const localOrd = await orderStore.getOrder(orderId);
        if (localOrd) {
          const upd = await orderStore.updateOrderStatus(orderId, 'cancelled', {
            actor: `admin:${admin.email}`,
            note: cleanNote || 'Cancelled by admin',
          });
          if (!upd.ok) return sendJson(res, upd.status || 409, { ok: false, error: upd.error });
          await logAudit(admin, 'order.cancel', 'order', orderId, { oldStatus: upd.oldStatus, newStatus: 'cancelled', note: cleanNote }, req);
          return sendJson(res, 200, { ok: true, status: 'cancelled', orderId });
        }
        return sendJson(res, 404, { ok: false, error: 'Order not found.' });
      }

      if (action === 'refund') {
        const localOrd = await orderStore.getOrder(orderId);
        if (localOrd) {
          const upd = await orderStore.updateOrderStatus(orderId, 'refunded', {
            actor: `admin:${admin.email}`,
            note: cleanNote || 'Refunded by admin',
          });
          if (!upd.ok) return sendJson(res, upd.status || 409, { ok: false, error: upd.error });
          // Also sync revocation to Supabase if present
          await sbRest('/rpc/core_admin_refund_order', {
            method: 'POST',
            token,
            body: { p_order_id: orderId, p_reason: cleanNote || 'Refunded by admin' },
          }).catch(() => {});
          await logAudit(admin, 'order.refund', 'order', orderId, { oldStatus: upd.oldStatus, newStatus: 'refunded', note: cleanNote }, req);
          return sendJson(res, 200, { ok: true, status: 'refunded', orderId });
        }
        const r = await sbRest('/rpc/core_admin_refund_order', {
          method: 'POST',
          token,
          body: { p_order_id: orderId, p_reason: cleanNote || 'Refunded by admin' },
        });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Refund failed.' });
        await logAudit(admin, 'order.refund', 'order', orderId, { oldStatus: 'paid', newStatus: 'refunded', note: cleanNote }, req);
        return sendJson(res, 200, { ok: true, result: r.data });
      }

      if (action === 'resend') {
        const localOrd = await orderStore.getOrder(orderId);
        if (localOrd) {
          if (localOrd.status !== 'paid') {
            return sendJson(res, 409, { ok: false, error: 'Order is not completed/paid yet — key delivery emails are only sent for completed orders.' });
          }
          const pdfBuf = sec.generateInvoicePdf(localOrd);
          const siteOrigin = (process.env.SITE_URL || 'https://www.slickcheats.com').replace(/\/+$/, '');
          const accessToken = sec.signOrderAccessToken(localOrd.orderId, localOrd.email);
          const invoiceUrl = `${siteOrigin}/invoice/${encodeURIComponent(localOrd.orderId)}?access=${encodeURIComponent(accessToken)}`;
          const totalEur = Number(localOrd.totalEur) || 0;
          const mailRes = await sendTransactionalEmail(buildOrderCompletedEmail({
            order: localOrd,
            totalFormatted: `€${totalEur.toFixed(2)}`,
            invoiceUrl,
            pdfBuf,
          }));
          await logAudit(admin, 'order.resend_email', 'order', orderId, { email: localOrd.email, sent: mailRes.sent, status: mailRes.httpStatus }, req);
          if (!mailRes.sent) {
            return sendJson(res, 502, { ok: false, error: `Resend failed (${mailRes.httpStatus || mailRes.error || 'error'})` });
          }
          return sendJson(res, 200, { ok: true, message: `Completed order key email sent to ${localOrd.email}` });
        }
        const oR = await sbRest(`/orders?id=eq.${encodeURIComponent(orderId)}&select=*`, { token });
        const ord = oR.data?.[0];
        if (!ord) return sendJson(res, 404, { ok: false, error: 'Order not found.' });
        await logAudit(admin, 'order.resend_email', 'order', orderId, { email: ord.email }, req);
        return sendJson(res, 200, { ok: true, message: `Delivery receipt re-queued for ${ord.email}` });
      }
      return sendJson(res, 400, { ok: false, error: 'Invalid order action.' });
    }

    // 7. CUSTOMERS / USERS MANAGEMENT
    if (pathname === '/api/admin/users' && req.method === 'GET') {
      const [uR, oR, upR] = await Promise.all([
        sbRest('/profiles?order=created_at.desc&limit=500&select=*', { token }),
        sbRest('/orders?order=created_at.desc&limit=1000&select=id,user_id,total_eur,payment_status,payment_method,created_at', { token }),
        sbRest('/user_products?limit=1000&select=user_id,product_name,variant_label,license_key,status', { token }),
      ]);
      if (!uR.ok) return sendJson(res, uR.status, { ok: false, error: uR.data?.message || 'Failed to load users.' });
      const ordByUser = new Map();
      const prodByUser = new Map();
      for (const o of (oR.data || [])) {
        const list = ordByUser.get(o.user_id) || [];
        list.push(o);
        ordByUser.set(o.user_id, list);
      }
      for (const p of (upR.data || [])) {
        const list = prodByUser.get(p.user_id) || [];
        list.push(p);
        prodByUser.set(p.user_id, list);
      }
      let users = (uR.data || []).map((u) => {
        const uOrders = ordByUser.get(u.id) || [];
        const spent = uOrders.filter((o) => o.payment_status !== 'Refunded').reduce((s, o) => s + (parseFloat(o.total_eur) || 0), 0);
        return {
          ...u,
          order_count: uOrders.length,
          total_spent: Math.round(spent * 100) / 100,
          orders: uOrders,
          owned_products: prodByUser.get(u.id) || [],
        };
      });
      if (query.q) {
        const q = String(query.q).toLowerCase();
        users = users.filter((u) => (u.username || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q));
      }
      return sendJson(res, 200, { ok: true, users });
    }

    const userIdMatch = pathname.match(/^\/api\/admin\/users\/([a-f0-9-]+)$/i);
    if (userIdMatch && req.method === 'PUT') {
      const id = userIdMatch[1];
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const patch = { updated_at: new Date().toISOString() };

      if (body.role !== undefined) {
        if (admin.role !== 'ADMIN') {
          return sendJson(res, 403, { ok: false, error: 'Only ADMIN can change account roles.' });
        }
        if (!['USER', 'STAFF', 'ADMIN'].includes(body.role)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid role.' });
        }
        patch.role = body.role;
      }
      if (body.is_banned !== undefined) {
        patch.is_banned = Boolean(body.is_banned);
        patch.ban_reason = String(body.ban_reason || '');
      }
      if (body.balance !== undefined) {
        const bal = Math.max(0, Math.round((parseFloat(body.balance) || 0) * 100) / 100);
        patch.balance = bal;
      }

      const r = await sbRest(`/profiles?id=eq.${id}`, { method: 'PATCH', token, prefer: 'return=representation', body: patch });
      if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Could not update user.' });
      const act = body.is_banned !== undefined ? (body.is_banned ? 'user.ban' : 'user.unban') : 'user.update';
      await logAudit(admin, act, 'user', id, patch, req);
      return sendJson(res, 200, { ok: true, user: r.data?.[0] });
    }

    // 8. COUPONS CRUD
    if (pathname === '/api/admin/coupons') {
      if (req.method === 'GET') {
        const [cR, pR, catR] = await Promise.all([
          sbRest('/coupons?order=created_at.desc&select=*', { token }),
          sbRest('/products?order=name.asc&select=id,name', { token }),
          sbRest('/categories?order=name.asc&select=id,name', { token }),
        ]);
        if (!cR.ok) return sendJson(res, cR.status, { ok: false, error: cR.data?.message || 'Failed to load coupons.' });
        return sendJson(res, 200, { ok: true, coupons: cR.data || [], products: pR.data || [], categories: catR.data || [] });
      }
      if (req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        if (!body.code || !(parseFloat(body.discount_value) > 0)) {
          return sendJson(res, 400, { ok: false, error: 'Coupon code and positive discount value are required.' });
        }
        const payload = {
          code: String(body.code).trim().toUpperCase(),
          discount_type: body.discount_type === 'fixed' ? 'fixed' : 'percentage',
          discount_value: parseFloat(body.discount_value),
          max_uses: body.max_uses ? parseInt(body.max_uses, 10) : null,
          max_uses_per_user: parseInt(body.max_uses_per_user, 10) || 1,
          min_order_eur: Math.max(0, parseFloat(body.min_order_eur) || 0),
          expires_at: body.expires_at ? new Date(body.expires_at).toISOString() : null,
          restricted_product_id: body.restricted_product_id || null,
          restricted_category_id: body.restricted_category_id || null,
          is_active: body.is_active !== false,
        };
        const r = await sbRest('/coupons', { method: 'POST', token, prefer: 'return=representation', body: payload });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Could not create coupon.' });
        await logAudit(admin, 'coupon.create', 'coupon', r.data?.[0]?.id, payload, req);
        return sendJson(res, 200, { ok: true, coupon: r.data?.[0] });
      }
    }

    const couponIdMatch = pathname.match(/^\/api\/admin\/coupons\/([a-f0-9-]+)$/i);
    if (couponIdMatch) {
      const id = couponIdMatch[1];
      if (req.method === 'PUT') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const patch = {
          code: String(body.code || '').trim().toUpperCase(),
          discount_type: body.discount_type === 'fixed' ? 'fixed' : 'percentage',
          discount_value: parseFloat(body.discount_value) || 0,
          max_uses: body.max_uses ? parseInt(body.max_uses, 10) : null,
          max_uses_per_user: parseInt(body.max_uses_per_user, 10) || 1,
          min_order_eur: Math.max(0, parseFloat(body.min_order_eur) || 0),
          expires_at: body.expires_at ? new Date(body.expires_at).toISOString() : null,
          restricted_product_id: body.restricted_product_id || null,
          restricted_category_id: body.restricted_category_id || null,
          is_active: body.is_active !== false,
        };
        const r = await sbRest(`/coupons?id=eq.${id}`, { method: 'PATCH', token, prefer: 'return=representation', body: patch });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Update failed.' });
        await logAudit(admin, 'coupon.update', 'coupon', id, patch, req);
        return sendJson(res, 200, { ok: true, coupon: r.data?.[0] });
      }
      if (req.method === 'DELETE') {
        const r = await sbRest(`/coupons?id=eq.${id}`, { method: 'DELETE', token });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: 'Delete failed.' });
        await logAudit(admin, 'coupon.delete', 'coupon', id, {}, req);
        return sendJson(res, 200, { ok: true });
      }
    }

    // 9. STORE SETTINGS, PAYMENT GATEWAYS & DISCORD WEBHOOKS
    if (pathname === '/api/admin/settings') {
      if (req.method === 'GET') {
        const r = await sbRest('/store_settings?id=eq.1&select=*', { token });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Failed to load settings.' });
        const row = r.data?.[0] || {};
        // Mask encrypted gateway secrets before sending to UI
        const gw = JSON.parse(JSON.stringify(row.gateways || {}));
        for (const provider of Object.keys(gw)) {
          for (const k of Object.keys(gw[provider] || {})) {
            if (k.endsWith('_enc') && gw[provider][k]) {
              gw[provider][k.replace(/_enc$/, '_masked')] = maskSecret(gw[provider][k]);
              delete gw[provider][k];
            }
          }
        }
        return sendJson(res, 200, { ok: true, settings: { ...row, gateways: gw } });
      }
      if (req.method === 'PUT') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const existingR = await sbRest('/store_settings?id=eq.1&select=gateways', { token });
        const existingGw = existingR.data?.[0]?.gateways || {};

        // Merge gateways preserving existing encrypted secrets unless newly entered
        const nextGw = JSON.parse(JSON.stringify(existingGw));
        if (body.gateways && typeof body.gateways === 'object') {
          for (const [prov, cfg] of Object.entries(body.gateways)) {
            nextGw[prov] = { ...(nextGw[prov] || {}) };
            for (const [k, v] of Object.entries(cfg || {})) {
              if (k.endsWith('_secret') || k === 'api_key') {
                if (v && !String(v).includes('••••')) {
                  nextGw[prov][`${k}_enc`] = encryptSecret(v);
                }
              } else if (!k.endsWith('_masked')) {
                nextGw[prov][k] = v;
              }
            }
          }
        }

        const patch = {
          store_name: String(body.store_name || 'SlickCheats').trim(),
          logo_url: String(body.logo_url || '/assets/slick-logo.svg'),
          favicon_url: String(body.favicon_url || ''),
          maintenance_mode: Boolean(body.maintenance_mode),
          announcement_enabled: Boolean(body.announcement_enabled),
          announcement_text: String(body.announcement_text || ''),
          announcement_link: String(body.announcement_link || ''),
          discord_invite: String(body.discord_invite || ''),
          discord_webhook_url: String(body.discord_webhook_url || ''),
          webhook_events: body.webhook_events || { new_order: true, low_stock: true, status_change: true },
          gateways: nextGw,
          updated_at: new Date().toISOString(),
        };

        const r = await sbRest('/store_settings?id=eq.1', { method: 'PATCH', token, prefer: 'return=representation', body: patch });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Could not save settings.' });
        await logAudit(admin, 'settings.update', 'store_settings', '1', {
          store_name: patch.store_name,
          maintenance_mode: patch.maintenance_mode,
          announcement_enabled: patch.announcement_enabled,
        }, req);
        return sendJson(res, 200, { ok: true });
      }
    }

    if (pathname === '/api/admin/webhooks/test' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const url = (body.webhook_url || '').trim();
      if (url) {
        await sbRest('/store_settings?id=eq.1', { method: 'PATCH', token, body: { discord_webhook_url: url } });
      }
      const resW = await dispatchDiscordWebhook(token, 'test', {
        title: 'SlickCheats Webhook Connected',
        description: `Test notification triggered by **${admin.email}** from the SlickCheats Admin Panel.`,
        fields: [
          { name: 'Environment', value: 'Production', inline: true },
          { name: 'Status', value: 'Operational', inline: true },
        ],
      });
      await logAudit(admin, 'webhook.test', 'webhook', 'discord', resW, req);
      if (!resW.sent) return sendJson(res, 400, { ok: false, error: `Discord webhook failed (${resW.reason || resW.status || resW.error}). Check URL.` });
      return sendJson(res, 200, { ok: true, status: resW.status });
    }

    if (pathname === '/api/admin/email/test' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const toEmail = String(body.email || '').trim();
      const mailType = String(body.type || 'order_completed').trim().toLowerCase();
      if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
        return sendJson(res, 400, { ok: false, error: 'Enter a valid recipient email address.' });
      }
      const siteOrigin = (process.env.SITE_URL || 'https://www.slickcheats.com').replace(/\/+$/, '');
      let msg;
      if (mailType === 'welcome') {
        msg = buildWelcomeEmail({
          username: toEmail.split('@')[0] || 'Customer',
          email: toEmail,
        });
      } else {
        const testOrderId = `ORD-TEST-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const testInv = `INV-TEST-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const sampleOrd = {
          orderId: testOrderId,
          invoiceNumber: testInv,
          userId: null,
          username: toEmail.split('@')[0] || 'Guest',
          email: toEmail,
          paymentMethod: 'stripe',
          paymentMethodLabel: 'Credit / Debit Card (Stripe)',
          currency: 'EUR',
          subEur: 5.99,
          discEur: 0,
          totalEur: 5.99,
          status: 'paid',
          createdAt: Date.now(),
          paidAt: Date.now(),
          items: [{ title: 'Disconnect.Wtf Fortnite', variantLabel: '1 Day', qty: 1, unitEur: 5.99, lineTotalEur: 5.99 }],
          deliveredItems: [{ title: 'Disconnect.Wtf Fortnite', variantLabel: '1 Day', qty: 1, key: `SLICK-TEST-${crypto.randomBytes(3).toString('hex').toUpperCase()}` }],
        };
        const pdfBuf = sec.generateInvoicePdf(sampleOrd);
        msg = buildOrderCompletedEmail({
          order: sampleOrd,
          totalFormatted: '€5.99',
          invoiceUrl: `${siteOrigin}/store/`,
          pdfBuf,
        });
      }
      const resE = await sendTransactionalEmail(msg);
      await logAudit(admin, 'email.test', 'email', mailType, { to: toEmail, sent: resE.sent, httpStatus: resE.httpStatus, templateId: resE.templateId }, req);
      if (!resE.sent) {
        return sendJson(res, 502, { ok: false, error: `Resend failed (${resE.httpStatus || 'error'}): ${resE.error || resE.note || 'Check Resend configuration.'}` });
      }
      return sendJson(res, 200, { ok: true, to: toEmail, templateId: resE.templateId, httpStatus: resE.httpStatus });
    }

    // 10. DEVELOPER API KEYS
    if (pathname === '/api/admin/api-keys') {
      if (req.method === 'GET') {
        const r = await sbRest('/api_keys?order=created_at.desc&select=id,name,key_prefix,scopes,is_active,last_used_at,created_at', { token });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Failed to load API keys.' });
        return sendJson(res, 200, { ok: true, apiKeys: r.data || [] });
      }
      if (req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const name = String(body.name || 'External Loader Key').trim();
        const rawKey = `cs_live_${crypto.randomBytes(20).toString('hex')}`;
        const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
        const prefix = rawKey.slice(0, 14) + '••••';
        const scopes = Array.isArray(body.scopes) && body.scopes.length ? body.scopes : ['verify:license', 'read:status'];

        const r = await sbRest('/api_keys', {
          method: 'POST',
          token,
          prefer: 'return=representation',
          body: { name, key_prefix: prefix, key_hash: keyHash, scopes, is_active: true, created_by: admin.id },
        });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Could not generate key.' });
        await logAudit(admin, 'apikey.create', 'api_key', r.data?.[0]?.id, { name, prefix }, req);
        return sendJson(res, 200, { ok: true, apiKey: r.data?.[0], rawKey });
      }
    }

    const apiKeyMatch = pathname.match(/^\/api\/admin\/api-keys\/([a-f0-9-]+)$/i);
    if (apiKeyMatch && req.method === 'DELETE') {
      const id = apiKeyMatch[1];
      const r = await sbRest(`/api_keys?id=eq.${id}`, { method: 'PATCH', token, body: { is_active: false } });
      if (!r.ok) return sendJson(res, r.status, { ok: false, error: 'Could not revoke API key.' });
      await logAudit(admin, 'apikey.revoke', 'api_key', id, {}, req);
      return sendJson(res, 200, { ok: true });
    }

    // 11. SUPPORT TICKETS DESK (Admin/Staff management + full Customer 360° profile)
    if (pathname === '/api/admin/tickets' && req.method === 'GET') {
      const [tR, mR] = await Promise.all([
        sbRest('/support_tickets?order=updated_at.desc&limit=300&select=*', { token }),
        sbRest('/ticket_messages?select=ticket_id', { token }),
      ]);
      if (!tR.ok) return sendJson(res, tR.status, { ok: false, error: tR.data?.message || 'Failed to load tickets. Run admin_schema.sql.' });
      const msgCount = new Map();
      for (const m of (mR.data || [])) {
        msgCount.set(m.ticket_id, (msgCount.get(m.ticket_id) || 0) + 1);
      }
      let tickets = (tR.data || []).map((t) => ({
        ...t,
        message_count: msgCount.get(t.id) || 0,
      }));
      const counts = {
        all: tickets.length,
        open: tickets.filter((t) => t.status === 'Open').length,
        waiting: tickets.filter((t) => t.status === 'Waiting').length,
        answered: tickets.filter((t) => t.status === 'Answered').length,
        closed: tickets.filter((t) => t.status === 'Closed').length,
        unread: tickets.filter((t) => t.unread_by_staff && t.status !== 'Closed').length,
      };
      if (query.status) tickets = tickets.filter((t) => t.status.toLowerCase() === String(query.status).toLowerCase());
      if (query.priority) tickets = tickets.filter((t) => t.priority.toLowerCase() === String(query.priority).toLowerCase());
      if (query.q) {
        const q = String(query.q).toLowerCase();
        tickets = tickets.filter((t) =>
          (t.ticket_number || '').toLowerCase().includes(q)
          || (t.subject || '').toLowerCase().includes(q)
          || (t.user_email || '').toLowerCase().includes(q)
          || (t.username || '').toLowerCase().includes(q)
          || (t.category || '').toLowerCase().includes(q)
          || (t.order_id || '').toLowerCase().includes(q)
        );
      }
      return sendJson(res, 200, { ok: true, tickets, counts });
    }

    const admTicketMatch = pathname.match(/^\/api\/admin\/tickets\/([a-f0-9-]+)(?:\/(reply|ai-draft))?$/i);
    if (admTicketMatch) {
      const id = admTicketMatch[1];
      const sub = admTicketMatch[2] || '';

      if (sub === 'ai-draft' && req.method === 'POST') {
        const apiKey = getDeepSeekApiKey();
        if (!apiKey) {
          return sendJson(res, 400, { ok: false, error: 'DeepSeek API key not found. Add DEEPSEEK_API_KEY in .env.' });
        }
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const roughText = String(body.roughText || '').trim().slice(0, 1500);
        const tone = String(body.tone || 'professional').toLowerCase();
        if (!roughText) return sendJson(res, 400, { ok: false, error: 'Enter what you want to say first.' });

        const [tR, mR] = await Promise.all([
          sbRest(`/support_tickets?id=eq.${id}&select=subject,category,username`, { token }),
          sbRest(`/ticket_messages?ticket_id=eq.${id}&is_internal=eq.false&order=created_at.desc&limit=6&select=sender_name,sender_role,body`, { token }),
        ]);
        const tkt = tR.data?.[0] || {};
        const recentCtx = (Array.isArray(mR.data) ? mR.data.reverse() : [])
          .filter((m) => !String(m.body || '').startsWith('[SYSTEM] '))
          .map((m) => `${m.sender_role === 'USER' ? 'Customer' : 'Staff'}: ${String(m.body || '').slice(0, 260)}`)
          .join('\n');

        const toneHint = tone === 'short'
          ? 'Keep it extra brief (1-2 short sentences max), crisp, and direct.'
          : tone === 'friendly'
            ? 'Keep it warm, helpful, natural, and concise (2-3 sentences max).'
            : 'Keep it clean, polished, professional, and concise (2-4 sentences max).';

        const dsResp = await fetch('https://api.deepseek.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'deepseek-chat',
            temperature: 0.35,
            max_tokens: 320,
            messages: [
              {
                role: 'system',
                content:
                  'You are a SlickCheats Support Specialist rewriting a staff member\'s rough note into a ready-to-send customer reply.\n' +
                  'RULES:\n' +
                  `- ${toneHint}\n` +
                  '- Output ONLY the final reply message (no quotes, no preamble, no "Subject:", no sign-off signature block).\n' +
                  '- Match the language of the customer/staff note (German or English).\n' +
                  '- Never invent prices, refund promises, or technical claims not present in the staff note.',
              },
              {
                role: 'user',
                content:
                  `Ticket: ${tkt.subject || 'Support'} (${tkt.category || 'General'})\n` +
                  `Customer: ${tkt.username || 'Customer'}\n` +
                  (recentCtx ? `Recent conversation:\n${recentCtx}\n\n` : '\n') +
                  `Staff rough note to rewrite professionally:\n${roughText}`,
              },
            ],
          }),
        });
        const dsJson = await dsResp.json().catch(() => ({}));
        if (!dsResp.ok || !dsJson.choices?.[0]?.message?.content) {
          return sendJson(res, 502, { ok: false, error: dsJson.error?.message || `DeepSeek HTTP ${dsResp.status}` });
        }
        const draft = String(dsJson.choices[0].message.content).trim().replace(/^["']|["']$/g, '');
        return sendJson(res, 200, { ok: true, draft });
      }

      if (!sub && req.method === 'GET') {
        const [tR, mR] = await Promise.all([
          sbRest(`/support_tickets?id=eq.${id}&select=*`, { token }),
          sbRest(`/ticket_messages?ticket_id=eq.${id}&order=created_at.asc&select=*`, { token }),
        ]);
        const ticket = tR.data?.[0];
        if (!ticket) return sendJson(res, 404, { ok: false, error: 'Ticket not found.' });

        // Fetch full Customer 360° profile (profile, orders, owned products/keys, other tickets)
        const uid = ticket.user_id;
        const [pR, oR, upR, otherTR] = await Promise.all([
          sbRest(`/profiles?id=eq.${uid}&select=*`, { token }),
          sbRest(`/orders?user_id=eq.${uid}&order=created_at.desc&limit=50&select=*`, { token }),
          sbRest(`/user_products?user_id=eq.${uid}&order=purchased_at.desc&limit=100&select=*`, { token }),
          sbRest(`/support_tickets?user_id=eq.${uid}&order=updated_at.desc&limit=20&select=id,ticket_number,subject,status,updated_at`, { token }),
        ]);

        if (ticket.unread_by_staff) {
          sbRest(`/support_tickets?id=eq.${id}`, { method: 'PATCH', token, body: { unread_by_staff: false } }).catch(() => {});
          ticket.unread_by_staff = false;
        }

        const profile = pR.data?.[0] || {
          id: uid,
          username: ticket.username,
          email: ticket.user_email,
          role: 'USER',
          balance: 0,
          is_banned: false,
          ban_reason: '',
        };
        const orders = Array.isArray(oR.data) ? oR.data : [];
        const ownedProducts = Array.isArray(upR.data) ? upR.data : [];
        const otherTickets = (Array.isArray(otherTR.data) ? otherTR.data : []).filter((ot) => ot.id !== id);
        const totalSpent = Math.round(orders.filter((o) => o.payment_status !== 'Refunded').reduce((s, o) => s + (parseFloat(o.total_eur) || 0), 0) * 100) / 100;

        return sendJson(res, 200, {
          ok: true,
          ticket,
          messages: Array.isArray(mR.data) ? mR.data : [],
          customer: {
            profile,
            totalSpent,
            orderCount: orders.length,
            orders,
            ownedProducts,
            otherTickets,
          },
        });
      }

      if (sub === 'reply' && req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const text = String(body.message || '').trim().slice(0, 4000);
        const isInternal = Boolean(body.is_internal);
        if (!text) return sendJson(res, 400, { ok: false, error: 'Reply text is required.' });

        const mR = await sbRest('/ticket_messages', {
          method: 'POST',
          token,
          prefer: 'return=representation',
          body: {
            ticket_id: id,
            sender_id: admin.id,
            sender_email: admin.email || '',
            sender_name: admin.username || (admin.email || '').split('@')[0] || 'SlickCheats Staff',
            sender_role: admin.role || 'ADMIN',
            body: text,
            is_internal: isInternal,
          },
        });
        if (!mR.ok) return sendJson(res, mR.status, { ok: false, error: mR.data?.message || 'Failed to send reply.' });

        let systemMessage = null;
        if (!isInternal) {
          const nextStatus = body.close_after ? 'Closed' : 'Answered';
          await sbRest(`/support_tickets?id=eq.${id}`, {
            method: 'PATCH',
            token,
            body: {
              status: nextStatus,
              assigned_to: admin.username || admin.email,
              last_message_preview: text.slice(0, 140),
              last_reply_by: 'staff',
              unread_by_user: true,
              unread_by_staff: false,
              closed_at: nextStatus === 'Closed' ? new Date().toISOString() : null,
              updated_at: new Date().toISOString(),
            },
          });
          if (body.close_after) {
            const staffName = admin.username || (admin.email || '').split('@')[0] || 'SlickCheats Support';
            const sysR = await sbRest('/ticket_messages', {
              method: 'POST',
              token,
              prefer: 'return=representation',
              body: {
                ticket_id: id,
                sender_id: admin.id,
                sender_email: admin.email || '',
                sender_name: staffName,
                sender_role: admin.role || 'ADMIN',
                body: `[SYSTEM] Ticket marked as Resolved & Closed by ${staffName}`,
                is_internal: false,
              },
            });
            systemMessage = sysR.data?.[0] || null;
          }
        }

        await logAudit(admin, isInternal ? 'ticket.note' : 'ticket.reply', 'support_ticket', id, { is_internal: isInternal, preview: text.slice(0, 80) }, req);
        return sendJson(res, 200, { ok: true, message: mR.data?.[0], systemMessage });
      }

      if (!sub && req.method === 'PUT') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const curR = await sbRest(`/support_tickets?id=eq.${id}&select=status`, { token });
        const prevStatus = curR.data?.[0]?.status || '';
        const patch = { updated_at: new Date().toISOString() };
        if (['Open', 'Answered', 'Waiting', 'Closed'].includes(body.status)) {
          patch.status = body.status;
          patch.closed_at = body.status === 'Closed' ? new Date().toISOString() : null;
          if (body.status !== prevStatus) {
            patch.unread_by_user = true;
          }
        }
        if (['Low', 'Normal', 'High', 'Urgent'].includes(body.priority)) patch.priority = body.priority;
        if (typeof body.assigned_to === 'string') patch.assigned_to = body.assigned_to;

        const r = await sbRest(`/support_tickets?id=eq.${id}`, { method: 'PATCH', token, prefer: 'return=representation', body: patch });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Update failed.' });

        let systemMessage = null;
        if (patch.status && patch.status !== prevStatus) {
          const staffName = admin.username || (admin.email || '').split('@')[0] || 'SlickCheats Support';
          const statusMsgMap = {
            Closed: `[SYSTEM] Ticket marked as Resolved & Closed by ${staffName}`,
            Open: prevStatus === 'Closed'
              ? `[SYSTEM] Ticket reopened by ${staffName}`
              : `[SYSTEM] Ticket status changed to Open by ${staffName}`,
            Waiting: `[SYSTEM] Ticket status changed to Waiting on Customer by ${staffName}`,
            Answered: `[SYSTEM] Ticket status changed to Answered by ${staffName}`,
          };
          const sysText = statusMsgMap[patch.status] || `[SYSTEM] Ticket status changed to ${patch.status} by ${staffName}`;
          const sysR = await sbRest('/ticket_messages', {
            method: 'POST',
            token,
            prefer: 'return=representation',
            body: {
              ticket_id: id,
              sender_id: admin.id,
              sender_email: admin.email || '',
              sender_name: staffName,
              sender_role: admin.role || 'ADMIN',
              body: sysText,
              is_internal: false,
            },
          });
          systemMessage = sysR.data?.[0] || null;
        }

        await logAudit(admin, 'ticket.update', 'support_ticket', id, patch, req);
        return sendJson(res, 200, { ok: true, ticket: r.data?.[0], systemMessage });
      }

      if (!sub && req.method === 'DELETE') {
        const r = await sbRest(`/support_tickets?id=eq.${id}`, { method: 'DELETE', token });
        if (!r.ok) return sendJson(res, r.status, { ok: false, error: 'Delete failed.' });
        await logAudit(admin, 'ticket.delete', 'support_ticket', id, {}, req);
        return sendJson(res, 200, { ok: true });
      }
    }

    // 11.5. CUSTOMER REVIEWS & FEEDBACK (Supabase synced: list, create, edit 1-5 stars, reply, delete)
    if (pathname === '/api/admin/reviews' && req.method === 'GET') {
      if (!reviewStore) return sendJson(res, 503, { ok: false, error: 'Review store unavailable.' });
      try {
        const data = await reviewStore.listAllAdmin({
          q: query.q || '',
          rating: query.rating || '',
          status: query.status || '',
        });
        return sendJson(res, 200, { ok: true, ...data });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message || 'Failed to load reviews.' });
      }
    }

    if (pathname === '/api/admin/reviews' && req.method === 'POST') {
      if (!reviewStore) return sendJson(res, 503, { ok: false, error: 'Review store unavailable.' });
      const body = parseJson(await readBody(req, 64 * 1024));
      if (!body) return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
      const result = await reviewStore.createAdminReview({
        author: body.author,
        productName: body.product_name || body.productName || '',
        rating: body.rating,
        quote: body.quote,
        adminReply: body.admin_reply || body.adminReply || '',
        adminRepliedBy: user.username || 'SlickCheats Team',
        isPublished: body.is_published !== false,
      });
      if (!result.ok) return sendJson(res, result.status || 400, result);
      await writeAudit(token, user, 'review.create', 'review', result.review.id, { author: result.review.author, rating: result.review.rating }, ip);
      return sendJson(res, 201, result);
    }

    const revMatch = pathname.match(/^\/api\/admin\/reviews\/([a-f0-9-]{36})$/i);
    if (revMatch) {
      if (!reviewStore) return sendJson(res, 503, { ok: false, error: 'Review store unavailable.' });
      const revId = revMatch[1];
      if (req.method === 'PATCH') {
        const body = parseJson(await readBody(req, 64 * 1024));
        if (!body) return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
        const result = await reviewStore.updateAdminReview(revId, body, user.username || 'SlickCheats Team');
        if (!result.ok) return sendJson(res, result.status || 400, result);
        await writeAudit(token, user, 'review.update', 'review', revId, {
          rating: result.review.rating,
          is_published: result.review.isPublished,
          has_reply: Boolean(result.review.adminReply),
        }, ip);
        return sendJson(res, 200, result);
      }
      if (req.method === 'DELETE') {
        const result = await reviewStore.deleteAdminReview(revId);
        if (!result.ok) return sendJson(res, result.status || 400, result);
        await writeAudit(token, user, 'review.delete', 'review', revId, { author: result.deleted?.author || '' }, ip);
        return sendJson(res, 200, result);
      }
    }

    // 12. AUDIT LOGS
    if (pathname === '/api/admin/audit-logs' && req.method === 'GET') {
      const r = await sbRest('/audit_logs?order=created_at.desc&limit=200&select=*', { token });
      if (!r.ok) return sendJson(res, r.status, { ok: false, error: r.data?.message || 'Failed to load audit logs.' });
      let logs = r.data || [];
      if (query.q) {
        const q = String(query.q).toLowerCase();
        logs = logs.filter((l) =>
          (l.action || '').toLowerCase().includes(q)
          || (l.admin_email || '').toLowerCase().includes(q)
          || (l.target_type || '').toLowerCase().includes(q)
          || (l.target_id || '').toLowerCase().includes(q)
        );
      }
      return sendJson(res, 200, { ok: true, logs });
    }

    return sendJson(res, 404, { ok: false, error: 'Admin endpoint not found.' });
  }

  return { handle, dispatchDiscordWebhook, getClientIp, sbAnonRpc };
}

module.exports = { createAdminHandler };
