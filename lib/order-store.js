'use strict';

const sec = require('./security');
const eonReseller = require('./eon-reseller');
const { randomUUID } = require('node:crypto');

const ORDER_TTL_MS = Math.max(5, parseInt(process.env.ORDER_EXPIRE_MINUTES || '60', 10) || 60) * 60 * 1000;
const TAX_RATE_PCT = Math.max(0, Math.min(50, parseFloat(process.env.STORE_TAX_RATE || '0') || 0));

const VALID_TRANSITIONS = {
  pending: new Set(['paid', 'cancelled', 'expired']),
  expired: new Set(['late_payment_review']),
  late_payment_review: new Set(['paid', 'cancelled']), // ONLY manual admin can confirm or cancel late payment
  paid: new Set(['refunded']),
  cancelled: new Set(),
  refunded: new Set(),
};

function rowToOrder(r) {
  if (!r) return null;
  return {
    orderId: r.order_id,
    invoiceNumber: r.invoice_number,
    status: r.status,
    createdAt: r.created_at == null ? null : Number(r.created_at),
    updatedAt: r.updated_at == null ? null : Number(r.updated_at),
    expiresAt: r.expires_at == null ? null : Number(r.expires_at),
    paidAt: r.paid_at == null ? null : Number(r.paid_at),
    email: r.email,
    username: r.username,
    userId: r.user_id || null,
    sessionId: r.session_id || null,
    clientIp: r.client_ip || '',
    currency: r.currency || 'EUR',
    paymentMethod: r.payment_method,
    paymentMethodLabel: r.payment_method_label,
    items: JSON.parse(r.items_json || '[]'),
    deliveredItems: JSON.parse(r.delivered_items_json || '[]'),
    statusHistory: JSON.parse(r.status_history_json || '[]'),
    crypto: r.crypto_json ? JSON.parse(r.crypto_json) : null,
    subEur: Number(r.sub_eur || 0),
    discEur: Number(r.disc_eur || 0),
    taxRatePct: Number(r.tax_rate_pct || 0),
    taxEur: Number(r.tax_eur || 0),
    totalEur: Number(r.total_eur || 0),
    coupon: r.coupon || '',
    txHash: r.tx_hash || null,
    confirmations: Number(r.confirmations || 0),
  };
}

function createOrderStore({ dbCtx, catalog, CURRENCIES }) {
  const { query, runTx } = dbCtx;
  const prepare = (sql) => ({
    get: async (...args) => (await query(sql, args)).rows[0],
    all: async (...args) => (await query(sql, args)).rows,
    run: async (...args) => (await query(sql, args)).rowCount,
  });

  const stmtGetInv = prepare('SELECT * FROM shop_runtime.invoices WHERE order_id = $1');
  const stmtLockInv = prepare('SELECT * FROM shop_runtime.invoices WHERE order_id = $1 FOR UPDATE');
  const stmtListInv = prepare('SELECT * FROM shop_runtime.invoices ORDER BY created_at DESC LIMIT 500');
  const stmtUsedCryptoAmounts = prepare("SELECT crypto_json FROM shop_runtime.invoices WHERE payment_method = 'crypto' AND crypto_json IS NOT NULL");
  const stmtInsertInv = prepare(`
    INSERT INTO shop_runtime.invoices (
      order_id, invoice_number, user_id, session_id, email, username, status,
      payment_method, payment_method_label, currency, sub_eur, disc_eur,
      tax_rate_pct, tax_eur, total_eur, coupon, crypto_json, items_json,
      delivered_items_json, status_history_json, tx_hash, confirmations,
      client_ip, created_at, updated_at, expires_at, paid_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27)
  `);
  const stmtAudit = prepare(`
    INSERT INTO shop_runtime.security_audit_logs (ts, actor, action, order_id, old_status, new_status, details_json, ip)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  `);
  const stmtCheckTx = prepare('SELECT order_id FROM shop_runtime.used_tx_hashes WHERE tx_hash = $1');
  const stmtInsertTx = prepare('INSERT INTO shop_runtime.used_tx_hashes (tx_hash, coin, order_id, amount_received, recorded_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING');
  const stmtClaimWebhook = prepare('INSERT INTO shop_runtime.webhook_events (event_id, order_id, processed_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING');
  const stmtCheckWebhook = prepare('SELECT event_id FROM shop_runtime.webhook_events WHERE event_id = $1');

  const stmtGetCart = prepare('SELECT items_json FROM shop_runtime.shopping_carts WHERE session_id = $1');
  const stmtUpsertCart = prepare(`
    INSERT INTO shop_runtime.shopping_carts (session_id, items_json, updated_at)
    VALUES ($1, $2, $3)
    ON CONFLICT(session_id) DO UPDATE SET items_json = excluded.items_json, updated_at = excluded.updated_at
  `);
  const stmtDelCart = prepare('DELETE FROM shop_runtime.shopping_carts WHERE session_id = $1');

  async function appendAuditLog(entry) {
    await stmtAudit.run(new Date().toISOString(), String(entry.actor || 'system'),
      String(entry.action || 'event'), entry.orderId || null, entry.oldStatus || null,
      entry.newStatus || null, JSON.stringify(entry), String(entry.ip || ''));
  }

  async function loadCart(sessionId) {
    return JSON.parse((await stmtGetCart.get(sessionId))?.items_json || '[]');
  }

  async function updateCart(sessionId, update) {
    return runTx(async () => {
      await query('SELECT pg_advisory_xact_lock(hashtextextended($1, 21))', [sessionId]);
      const items = await loadCart(sessionId);
      update(items);
      if (items.length) await stmtUpsertCart.run(sessionId, JSON.stringify(items), Date.now());
      else await stmtDelCart.run(sessionId);
      return items;
    });
  }

  async function isTxHashUsed(txHash, orderId = null) {
    if (!txHash) return false;
    const owner = await stmtCheckTx.get(String(txHash).trim().toLowerCase());
    return Boolean(owner && owner.order_id !== orderId);
  }

  async function reservePaymentTransaction(orderId, txHash, coin, amountReceived) {
    const hash = String(txHash || '').trim().toLowerCase();
    if (!hash) return true;
    const inserted = await stmtInsertTx.run(hash, coin || 'EXT', orderId, Number(amountReceived || 0), new Date().toISOString());
    return inserted === 1 || (await stmtCheckTx.get(hash))?.order_id === orderId;
  }

  async function getPreviouslyIssuedCryptoAmounts(coin) {
    return new Set((await stmtUsedCryptoAmounts.all()).map(row => JSON.parse(row.crypto_json))
      .filter(meta => meta?.coin === coin && meta.expectedAmount).map(meta => Number(meta.expectedAmount)));
  }

  async function claimWebhookEvent(eventId, orderId) {
    return (await stmtClaimWebhook.run(String(eventId), String(orderId), new Date().toISOString())) === 1;
  }

  async function isWebhookProcessed(eventId) {
    return Boolean(await stmtCheckWebhook.get(String(eventId)));
  }

  async function acquireBalanceLock(userId) {
    const now = Date.now();
    const owner = randomUUID();
    const result = await query(`
      INSERT INTO shop_runtime.balance_locks(user_id, locked_at, owner_token) VALUES ($1, $2, $3)
      ON CONFLICT (user_id) DO UPDATE SET locked_at = excluded.locked_at, owner_token = excluded.owner_token
      WHERE shop_runtime.balance_locks.locked_at < $4
    `, [String(userId), now, owner, now - 120_000]);
    return result.rowCount === 1 ? owner : null;
  }

  async function releaseBalanceLock(userId, owner) {
    await query('DELETE FROM shop_runtime.balance_locks WHERE user_id = $1 AND owner_token = $2', [String(userId), owner]);
  }

  function resolveAuthoritativeItems(cartItems) {
    if (!Array.isArray(cartItems) || !cartItems.length) {
      return { ok: false, error: 'Your cart is empty.' };
    }
    const resolved = [];
    for (const raw of cartItems) {
      const qty = parseInt(raw.qty, 10);
      if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
        return { ok: false, error: 'Invalid item quantity (must be 1..20).' };
      }
      const route = String(raw.route || '');
      const prod = catalog[route];
      if (!prod || !prod.available) {
        return { ok: false, error: `Unknown product in cart: ${route}` };
      }
      const baseRate = (CURRENCIES[prod.currency] || CURRENCIES.USD).rate;
      const lineId = String(raw.id || '');
      let unitUsd = 0;
      let title = prod.title;
      let variantLabel = 'Standard';

      if (lineId.includes('::addon::')) {
        const parts = lineId.split('::');
        const aid = parts[2] || '';
        const planId = parts[3] || '';
        const ad = prod.addons && prod.addons[aid];
        if (!ad) return { ok: false, error: `Unknown add-on in cart for ${prod.title}` };
        const plan = (ad.plans && ad.plans[planId]) || { label: 'Add-on', price: ad.price };
        const pNum = Number(plan.price || ad.price || 0);
        if (!Number.isFinite(pNum) || pNum <= 0) return { ok: false, error: 'Invalid add-on price.' };
        unitUsd = pNum / baseRate;
        title = ad.name;
        variantLabel = plan.label;
      } else {
        const vid = lineId.includes('::') ? lineId.split('::')[1] : Object.keys(prod.variants || {})[0];
        const variant = (prod.variants && prod.variants[vid]) || null;
        if (!variant) return { ok: false, error: `Unknown variant for ${prod.title}` };
        const pNum = Number(variant.price || 0);
        if (!Number.isFinite(pNum) || pNum <= 0) return { ok: false, error: 'Invalid variant price.' };
        unitUsd = pNum / baseRate;
        variantLabel = variant.label || 'Standard';
      }

      const unitEur = Math.round(unitUsd * CURRENCIES.EUR.rate * 100) / 100;
      const lineTotalEur = Math.round(unitEur * qty * 100) / 100;
      resolved.push({ id: lineId, route, title, variantLabel, qty, unitUsd, unitEur, lineTotalEur });
    }
    return { ok: true, items: resolved };
  }

  async function sweepExpiredOrders() {
    await runTx(async () => {
      const { rows } = await query(`
        UPDATE shop_runtime.invoices SET status = 'expired', updated_at = $1
        WHERE status = 'pending' AND payment_method NOT IN ('balance', 'stripe') AND expires_at < $1
          AND COALESCE(crypto_json::jsonb->>'provider', '') <> 'nowpayments'
        RETURNING order_id
      `, [Date.now()]);
      for (const { order_id } of rows) {
        await appendAuditLog({ actor: 'system', action: 'order.expired', orderId: order_id, oldStatus: 'pending', newStatus: 'expired' });
      }
    });
  }

  async function createPendingOrder({
    cartItems,
    email,
    username,
    userId,
    sessionId,
    currency,
    paymentMethod,
    paymentMethodLabel,
    couponCode = '',
    couponDiscountEur = 0,
    cryptoDiscountPct = 0,
    getCryptoMeta = null,
    clientIp = '127.0.0.1',
  }) {
    const resItems = resolveAuthoritativeItems(cartItems);
    if (!resItems.ok) return resItems;

    const subEur = Math.round(resItems.items.reduce((s, it) => s + it.lineTotalEur, 0) * 100) / 100;
    const cryptoDisc = cryptoDiscountPct > 0 ? Math.round(subEur * (cryptoDiscountPct / 100) * 100) / 100 : 0;
    const promoDisc = Math.max(0, Math.min(subEur - cryptoDisc, Number(couponDiscountEur) || 0));
    const discEur = Math.round((cryptoDisc + promoDisc) * 100) / 100;
    const netEur = Math.max(0.5, Math.round((subEur - discEur) * 100) / 100);
    const taxEur = Math.round(netEur * (TAX_RATE_PCT / 100) * 100) / 100;
    const totalEur = Math.round((netEur + taxEur) * 100) / 100;

    const now = Date.now();
    const orderId = sec.genOrderId();
    const invoiceNumber = sec.genInvoiceNumber();
    const cryptoMeta = getCryptoMeta ? await getCryptoMeta({ orderId, totalEur }) : null;
    const expiresAt = cryptoMeta?.quoteExpiresAt || now + ORDER_TTL_MS;

    const history = [{ at: new Date(now).toISOString(), from: null, to: 'pending', actor: userId || 'guest', note: 'Invoice created' }];
    const ord = {
      orderId,
      invoiceNumber,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      expiresAt,
      paidAt: null,
      email: String(email).trim(),
      username: username || String(email).trim().split('@')[0] || 'Customer',
      userId: userId || null,
      sessionId: sessionId || null,
      clientIp,
      currency: CURRENCIES[currency] ? currency : 'EUR',
      paymentMethod,
      paymentMethodLabel,
      items: resItems.items,
      subEur,
      discEur,
      coupon: couponCode || '',
      taxRatePct: TAX_RATE_PCT,
      taxEur,
      totalEur,
      crypto: cryptoMeta,
      txHash: null,
      confirmations: 0,
      deliveredItems: [],
      statusHistory: history,
    };

    await runTx(async () => {
      await stmtInsertInv.run(
        ord.orderId, ord.invoiceNumber, ord.userId, ord.sessionId, ord.email, ord.username, ord.status,
        ord.paymentMethod, ord.paymentMethodLabel, ord.currency, ord.subEur, ord.discEur,
        ord.taxRatePct, ord.taxEur, ord.totalEur, ord.coupon,
        ord.crypto ? JSON.stringify(ord.crypto) : null,
        JSON.stringify(ord.items), JSON.stringify([]), JSON.stringify(history),
        null, 0, ord.clientIp, ord.createdAt, ord.updatedAt, ord.expiresAt, null
      );
    });

    await appendAuditLog({
      actor: userId || `guest:${sessionId || 'anon'}`,
      action: 'order.created',
      orderId,
      invoiceNumber,
      oldStatus: null,
      newStatus: 'pending',
      totalEur,
      ip: clientIp,
    });

    return { ok: true, order: ord };
  }

  async function getOrder(orderId) {
    await sweepExpiredOrders();
    return rowToOrder(await stmtGetInv.get(String(orderId || '').trim()));
  }

  async function lockOrder(orderId) {
    await sweepExpiredOrders();
    return rowToOrder(await stmtLockInv.get(String(orderId || '').trim()));
  }

  async function listOrders() {
    await sweepExpiredOrders();
    return (await stmtListInv.all()).map(rowToOrder);
  }

  async function listPendingCryptoOrders(limit = 20) {
    await sweepExpiredOrders();
    const rows = await prepare(
      "SELECT * FROM shop_runtime.invoices WHERE status = 'pending' AND payment_method = 'crypto' AND crypto_json IS NOT NULL ORDER BY updated_at ASC, created_at ASC LIMIT $1"
    ).all(Math.max(1, Math.min(50, parseInt(limit, 10) || 20)));
    return rows.map(rowToOrder);
  }

  async function checkLicenseStock(items) {
    let poolItems = Array.isArray(items) ? items : [];
    if (eonReseller.isConfigured()) {
      const eonItems = poolItems.filter((it) => eonReseller.isEonItem(it));
      for (const it of eonItems) {
        if (!eonReseller.mapVariantToEonType(it.variantLabel)) {
          return false;
        }
      }
      poolItems = poolItems.filter((it) => !eonReseller.isEonItem(it));
      if (poolItems.length === 0) return true;
    }

    // Account for shared keys once per product, after all tier-specific stock.
    const { rows } = await query(`
      WITH requested AS (
        SELECT product.id AS product_id, tier.id AS tier_id, input.qty
        FROM jsonb_to_recordset($1::jsonb) AS input(route text, "variantLabel" text, qty int)
        LEFT JOIN LATERAL (
          SELECT id FROM public.products WHERE route = input.route ORDER BY id LIMIT 1
        ) product ON true
        LEFT JOIN LATERAL (
          SELECT id FROM public.product_tiers
          WHERE product_id = product.id AND lower(label) = lower(input."variantLabel")
          ORDER BY id LIMIT 1
        ) tier ON true
      ), demand AS (
        SELECT product_id, tier_id, sum(qty) AS qty FROM requested GROUP BY product_id, tier_id
      ), shortfalls AS (
        SELECT d.product_id, sum(greatest(0, d.qty - (
          SELECT count(*) FROM public.license_keys k
          WHERE k.product_id = d.product_id AND k.tier_id = d.tier_id AND k.status = 'Available'
        ))) AS missing
        FROM demand d GROUP BY d.product_id
      )
      SELECT NOT EXISTS (
        SELECT 1 FROM shortfalls s WHERE s.product_id IS NULL OR s.missing > (
          SELECT count(*) FROM public.license_keys k
          WHERE k.product_id = s.product_id AND k.tier_id IS NULL AND k.status = 'Available'
        )
      ) AS available
    `, [JSON.stringify(poolItems)]);
    return rows[0]?.available === true;
  }

  async function checkIssuedLicenses(order, keys) {
    const remaining = new Map();
    const lineKey = (item) => JSON.stringify([item.route, item.variantLabel || 'Standard']);
    for (const item of order.items) {
      const line = lineKey(item);
      remaining.set(line, (remaining.get(line) || 0) + item.qty);
    }
    for (const item of keys) {
      const line = lineKey(item);
      if (!remaining.get(line)) return false;
      remaining.set(line, remaining.get(line) - 1);
    }

    const { rows } = await query(`
      SELECT count(*)::int AS issued_count
      FROM jsonb_to_recordset($2::jsonb) AS item(route text, "variantLabel" text, key text)
      JOIN public.license_keys k ON k.key_value = item.key AND k.order_id = $1 AND k.status = 'Sold'
      JOIN public.products p ON p.id = k.product_id AND p.route = item.route
      LEFT JOIN public.product_tiers t ON t.id = k.tier_id AND t.product_id = p.id
      WHERE k.tier_id IS NULL OR lower(t.label) = lower(item."variantLabel")
    `, [order.orderId, JSON.stringify(keys)]);
    return rows[0]?.issued_count === keys.length;
  }

  async function recordCryptoCheck(orderId) {
    await query("UPDATE shop_runtime.invoices SET updated_at = $1 WHERE order_id = $2 AND status = 'pending'",
      [Date.now(), orderId]);
  }

  async function getPendingBalanceOrder(userId) {
    return rowToOrder(await prepare(
      "SELECT * FROM shop_runtime.invoices WHERE user_id = $1 AND payment_method = 'balance' AND status = 'pending' ORDER BY created_at DESC LIMIT 1"
    ).get(userId));
  }

  async function listOrdersForUser(userId) {
    if (!userId) return [];
    await sweepExpiredOrders();
    return (await prepare(
      'SELECT * FROM shop_runtime.invoices WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100'
    ).all(userId)).map(rowToOrder);
  }

  function canAccessOrder(order, { user, sessionId }) {
    if (!order) return false;
    if (user && ['ADMIN', 'STAFF'].includes(user.role)) return true;
    if (order.userId) return Boolean(user && user.id === order.userId);
    return Boolean(sessionId && order.sessionId && sec.timingSafeEq(sessionId, order.sessionId));
  }

  function canTransition(fromStatus, toStatus) {
    const allowed = VALID_TRANSITIONS[fromStatus];
    return Boolean(allowed && allowed.has(toStatus));
  }

  // Atomic ACID Mark-as-Paid with single-use TX hash enforcement & race-safe state transition
  async function markOrderPaid(orderId, { actor, source, txHash = null, coin = null, amountReceived = null, note = '', issuedItems = null, isAdminOverride = false, verifiedStripe = false }) {
    return runTx(async () => {
      const ord = rowToOrder(await stmtLockInv.get(String(orderId || '').trim()));
      if (!ord) return { ok: false, error: 'Order not found.', status: 404 };
      if (ord.status === 'paid') return { ok: true, alreadyPaid: true, order: ord };

      // Expired / late_payment_review can ONLY be marked paid by manual admin review
      if (ord.status === 'late_payment_review' && !isAdminOverride) {
        return { ok: false, error: 'Expired invoice with late payment requires manual admin review.', status: 409 };
      }
      const verifiedExpiredStripe = verifiedStripe && ord.paymentMethod === 'stripe' && ord.status === 'expired';
      const adminExpiredOverride = isAdminOverride && ord.status === 'expired';
      if (!canTransition(ord.status, 'paid') && !verifiedExpiredStripe && !adminExpiredOverride) {
        return { ok: false, error: `Invalid status transition: ${ord.status} -> paid is not allowed.`, status: 409 };
      }

      if (!await reservePaymentTransaction(ord.orderId, txHash, String(coin || ord.crypto?.coin || 'EXT'), amountReceived)) {
        return { ok: false, error: 'Transaction has already been used for another order.', status: 409 };
      }

      const now = Date.now();
      const oldStatus = ord.status;
      ord.status = 'paid';
      ord.paidAt = now;
      ord.updatedAt = now;
      if (txHash) ord.txHash = String(txHash).trim();
      ord.deliveredItems = (issuedItems && issuedItems.length ? issuedItems : ord.items).map((it) => {
        const isManualSupport = Boolean(it.manualSupportRequired || it.status === 'support_required');
        return {
          title: it.title,
          route: it.route,
          variantLabel: it.variantLabel || 'Standard',
          qty: it.qty || 1,
          key: isManualSupport ? '' : (it.key || sec.genLicenseKey('CORE')),
          manualSupportRequired: isManualSupport,
          status: isManualSupport ? 'support_required' : 'active',
        };
      });
      ord.statusHistory.push({
        at: new Date(now).toISOString(),
        from: oldStatus,
        to: 'paid',
        actor: actor || source || 'system',
        note: note || `Confirmed via ${source || 'payment'}`,
      });

      await prepare(`
        UPDATE shop_runtime.invoices
        SET status = 'paid', paid_at = $1, updated_at = $2, tx_hash = $3, delivered_items_json = $4, status_history_json = $5
        WHERE order_id = $6
      `).run(now, now, ord.txHash, JSON.stringify(ord.deliveredItems), JSON.stringify(ord.statusHistory), ord.orderId);

      await appendAuditLog({
        actor: actor || source || 'system',
        action: 'order.mark_paid',
        orderId: ord.orderId,
        oldStatus,
        newStatus: 'paid',
        source,
        txHash: ord.txHash,
        note,
      });
      return { ok: true, alreadyPaid: false, order: ord, oldStatus };
    });
  }

  async function updateOrderStatus(orderId, targetStatus, { actor, note = '', txHash = null }) {
    await sweepExpiredOrders();
    return runTx(async () => {
      const ord = rowToOrder(await stmtLockInv.get(String(orderId || '').trim()));
      if (!ord) return { ok: false, error: 'Order not found.', status: 404 };

      const oldStatus = ord.status;
      if (!canTransition(oldStatus, targetStatus)) {
        return { ok: false, error: `Invalid status transition: ${oldStatus} -> ${targetStatus} is not allowed.`, status: 409 };
      }

      const now = Date.now();
      ord.status = targetStatus;
      ord.updatedAt = now;
      if (txHash) ord.txHash = String(txHash).trim();

      if (targetStatus === 'refunded' || targetStatus === 'cancelled') {
        ord.deliveredItems = (ord.deliveredItems || []).map((it) => ({ ...it, status: 'revoked' }));
      }
      ord.statusHistory.push({
        at: new Date(now).toISOString(),
        from: oldStatus,
        to: targetStatus,
        actor: actor || 'admin',
        note: note || '',
      });

      await prepare(`
        UPDATE shop_runtime.invoices
        SET status = $1, updated_at = $2, tx_hash = $3, delivered_items_json = $4, status_history_json = $5
        WHERE order_id = $6
      `).run(ord.status, now, ord.txHash, JSON.stringify(ord.deliveredItems), JSON.stringify(ord.statusHistory), ord.orderId);

      await appendAuditLog({
        actor: actor || 'admin',
        action: `order.${targetStatus}`,
        orderId: ord.orderId,
        oldStatus,
        newStatus: targetStatus,
        note,
      });
      return { ok: true, alreadyPaid: false, order: ord, oldStatus };
    });
  }

  async function updateCryptoProgress(orderId, { txHash, confirmations }) {
    await runTx(async () => {
      const ord = rowToOrder(await stmtLockInv.get(String(orderId || '').trim()));
      if (!ord) return;
      await prepare('UPDATE shop_runtime.invoices SET tx_hash = COALESCE($1, tx_hash), confirmations = $2, updated_at = $3 WHERE order_id = $4')
        .run(txHash || null, typeof confirmations === 'number' ? confirmations : ord.confirmations, Date.now(), ord.orderId);
    });
  }

  function sanitizeOrderForCustomer(order, { includeDownloadLinks = false, loaderFiles = [] } = {}) {
    const isPaid = order.status === 'paid';
    const downloads =
      isPaid && includeDownloadLinks
        ? loaderFiles.map((fname) => ({
            filename: fname,
            url: `/api/downloads/${sec.signDownloadToken({
              orderId: order.orderId,
              userId: order.userId || order.sessionId || '',
              file: fname,
              expMs: Date.now() + 15 * 60 * 1000,
            })}`,
            expiresInSeconds: 900,
          }))
        : [];

    return {
      orderId: order.orderId,
      invoiceNumber: order.invoiceNumber,
      status: order.status,
      createdAt: order.createdAt,
      expiresAt: order.expiresAt,
      paidAt: order.paidAt,
      email: order.email,
      currency: order.currency,
      paymentMethod: order.paymentMethod,
      paymentMethodLabel: order.paymentMethodLabel,
      subEur: order.subEur,
      discEur: order.discEur,
      taxRatePct: order.taxRatePct,
      taxEur: order.taxEur,
      totalEur: order.totalEur,
      coupon: order.coupon,
      txHash: order.txHash,
      confirmations: order.confirmations,
      invoicePdfUrl: `/api/orders/${encodeURIComponent(order.orderId)}/invoice.pdf`,
      items: isPaid
        ? order.deliveredItems
        : order.items.map((it) => ({
            title: it.title,
            route: it.route,
            variantLabel: it.variantLabel,
            qty: it.qty,
            lineTotalEur: it.lineTotalEur,
          })),
      downloads,
    };
  }

  return {
    createPendingOrder,
    getOrder,
    lockOrder,
    getPendingBalanceOrder,
    listOrders,
    listPendingCryptoOrders,
    listOrdersForUser,
    canAccessOrder,
    canTransition,
    markOrderPaid,
    updateOrderStatus,
    updateCryptoProgress,
    sanitizeOrderForCustomer,
    claimWebhookEvent,
    isWebhookProcessed,
    isTxHashUsed,
    reservePaymentTransaction,
    getPreviouslyIssuedCryptoAmounts,
    acquireBalanceLock,
    releaseBalanceLock,
    loadCart,
    updateCart,
    appendAuditLog,
    resolveAuthoritativeItems,
    checkLicenseStock,
    checkIssuedLicenses,
    recordCryptoCheck,
  };
}

module.exports = { createOrderStore, VALID_TRANSITIONS };
