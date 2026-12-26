'use strict';

const VALID_EON_TYPES = new Set(['daily', '3day', 'weekly', 'monthly', 'yearly', 'lifetime']);
const VALID_LICENSE_ACTIONS = new Set(['hwid-reset', 'pause', 'unpause', 'delete']);
const MAX_COUNT_PER_REQUEST = 10;
const REQUEST_TIMEOUT_MS = 15000;

function getConfig() {
  const apiKey = String(process.env.EON_RESELLER_API_KEY || '').trim();
  const baseUrl = String(process.env.EON_RESELLER_BASE_URL || 'https://reseller.eon.wtf').trim().replace(/\/+$/, '');
  const fortniteProductId = String(process.env.EON_FORTNITE_PRODUCT_ID || 'fortnite_external').trim();
  const fortniteRoute = normalizeRoute(process.env.EON_FORTNITE_ROUTE || '/store/fortnite/fortnite-external/');
  const valorantProductId = String(process.env.EON_VALORANT_PRODUCT_ID || 'vgc_emulator_internal').trim();
  const valorantRoute = normalizeRoute(process.env.EON_VALORANT_ROUTE || '/store/valorant/vgc-emulator-internal/');
  const spooferProductId = String(process.env.EON_SPOOFER_PRODUCT_ID || 'temporary_spoofer').trim();
  const spooferRoute = normalizeRoute(process.env.EON_SPOOFER_ROUTE || '/store/spoofers/temporary-spoofer/');

  const routeToProductId = new Map();
  if (fortniteRoute && fortniteProductId) routeToProductId.set(fortniteRoute, fortniteProductId);
  if (valorantRoute && valorantProductId) routeToProductId.set(valorantRoute, valorantProductId);
  if (spooferRoute && spooferProductId) routeToProductId.set(spooferRoute, spooferProductId);

  // Optional JSON env override for additional Eon products: {"route":"/store/.../": "eon_product_id"}
  const rawMap = String(process.env.EON_PRODUCT_MAP || '').trim();
  if (rawMap) {
    try {
      const parsed = JSON.parse(rawMap);
      if (parsed && typeof parsed === 'object') {
        for (const [rt, pid] of Object.entries(parsed)) {
          const nrt = normalizeRoute(rt);
          const npid = String(pid || '').trim();
          if (nrt && npid) routeToProductId.set(nrt, npid);
        }
      }
    } catch {}
  }

  return {
    apiKey,
    baseUrl,
    fortniteProductId,
    fortniteRoute,
    valorantProductId,
    valorantRoute,
    spooferProductId,
    spooferRoute,
    routeToProductId,
  };
}

function normalizeRoute(route) {
  const s = String(route || '').trim().toLowerCase();
  if (!s) return '';
  const withLead = s.startsWith('/') ? s : `/${s}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

function isConfigured() {
  const { apiKey } = getConfig();
  return Boolean(apiKey && apiKey.length >= 8 && !/^YOUR_/i.test(apiKey));
}

function resolveProductIdByRoute(route) {
  const { routeToProductId } = getConfig();
  const norm = normalizeRoute(route);
  if (!norm) return null;
  if (routeToProductId.has(norm)) return routeToProductId.get(norm);
  for (const [mappedRoute, pid] of routeToProductId.entries()) {
    const slugPart = mappedRoute.split('/').filter(Boolean).pop();
    if (slugPart && norm.endsWith(`/${slugPart}/`)) return pid;
  }
  return null;
}

function isEonRoute(route) {
  return Boolean(resolveProductIdByRoute(route));
}

function isEonItem(item) {
  if (!item) return false;
  if (item.id && String(item.id).includes('::addon::')) return false;
  return isEonRoute(item.route);
}

function isEonProduct(prod) {
  if (!prod) return false;
  if (isEonRoute(prod.route)) return true;
  const slug = String(prod.slug || '').trim().toLowerCase();
  if (!slug) return false;
  const { routeToProductId } = getConfig();
  for (const [mappedRoute, pid] of routeToProductId.entries()) {
    const mappedSlug = mappedRoute.split('/').filter(Boolean).pop();
    if (slug === mappedSlug || slug === pid.toLowerCase()) return true;
  }
  return false;
}

function getEonProductIdForItem(item) {
  if (!isEonItem(item)) return null;
  return resolveProductIdByRoute(item.route);
}

/**
 * Strictly maps a storefront variant label (e.g. "1 day", "3 days", "1 Week", "1 Month", "1 Year", "Lifetime")
 * to an Eon Reseller API `type`. Returns null if unrecognized (fail-closed).
 */
function mapVariantToEonType(variantLabel) {
  const norm = String(variantLabel || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');

  if (!norm) return null;

  if (['daily', '1 day', '1day', '1 d', '1d', 'day', '24h', '24 hours', '24 hour'].includes(norm)) return 'daily';
  if (['3day', '3 days', '3 day', '3days', '3 d', '3d', '72h', '72 hours', '72 hour'].includes(norm)) return '3day';
  if (['weekly', '1 week', '1week', '1 w', '1w', 'week', '7 days', '7 day', '7days', '7d'].includes(norm)) return 'weekly';
  if (['monthly', '1 month', '1month', '1 m', '1m', 'month', '30 days', '30 day', '30days', '30d'].includes(norm)) return 'monthly';
  if (['yearly', '1 year', '1year', '1 y', '1y', 'year', '365 days', '365d', '12 months', '12 month'].includes(norm)) return 'yearly';
  if (['lifetime', 'life', 'perm', 'permanent', 'forever'].includes(norm)) return 'lifetime';

  return null;
}

function isInsufficientBalanceError(errOrMsg, httpStatus = 0) {
  const status = Number((errOrMsg && errOrMsg.httpStatus) || httpStatus || 0);
  const raw = typeof errOrMsg === 'string'
    ? errOrMsg
    : String((errOrMsg && (errOrMsg.apiError || errOrMsg.message)) || '');
  if (status === 402) return true;
  return /insufficient|not.?enough|low.?balance|no.?balance|out.?of.?balance|no.?funds|insufficient.?funds|insufficient.?credit|balance.?too.?low/i.test(raw);
}

async function deliverKeys({ productId, type, count = 1, fetchImpl = fetch }) {
  const cfg = getConfig();
  if (!cfg.apiKey) {
    throw new Error('EON_RESELLER_API_KEY is not configured');
  }
  const cleanProductId = String(productId || '').trim();
  const cleanType = String(type || '').trim().toLowerCase();
  const totalCount = parseInt(count, 10);

  if (!cleanProductId) throw new Error('Eon product_id is required');
  if (!VALID_EON_TYPES.has(cleanType)) throw new Error(`Unsupported Eon license type: ${cleanType}`);
  if (!Number.isInteger(totalCount) || totalCount < 1 || totalCount > 20) {
    throw new Error(`Invalid Eon key count: ${count}`);
  }

  const keys = [];
  const providerOrderIds = [];
  let totalCost = 0;
  let balanceRemaining = null;
  let remaining = totalCount;

  // Bounded batching: Eon accepts count 1..10 per request (max 2 requests for qty <= 20)
  for (let batch = 0; batch < 4 && remaining > 0; batch++) {
    const chunkCount = Math.min(MAX_COUNT_PER_REQUEST, remaining);
    const resp = await fetchImpl(`${cfg.baseUrl}/api/v1/reseller/api/deliver`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': cfg.apiKey,
      },
      body: JSON.stringify({
        product_id: cleanProductId,
        type: cleanType,
        count: chunkCount,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    let data = null;
    try {
      data = await resp.json();
    } catch {
      data = null;
    }

    if (!resp.ok || !data || data.status !== 'ok' || !Array.isArray(data.keys)) {
      const apiErr = (data && (data.error || data.message || data.detail)) || `HTTP ${resp.status}`;
      const err = new Error(`Eon Reseller deliver failed: ${apiErr} (product_id=${cleanProductId}, type=${cleanType})`);
      err.code = 'EON_DELIVER_FAILED';
      err.apiError = String(apiErr);
      err.httpStatus = resp.status;
      err.isInsufficientBalance = isInsufficientBalanceError(apiErr, resp.status);
      err.partialKeys = keys.slice();
      throw err;
    }

    const batchKeys = data.keys.map((k) => String(k || '').trim()).filter(Boolean);
    if (batchKeys.length !== chunkCount) {
      const err = new Error(`Eon Reseller returned ${batchKeys.length}/${chunkCount} keys`);
      err.code = 'EON_KEY_COUNT_MISMATCH';
      err.partialKeys = [...keys, ...batchKeys];
      throw err;
    }

    keys.push(...batchKeys);
    if (data.order_id) providerOrderIds.push(String(data.order_id));
    if (Number.isFinite(Number(data.cost))) totalCost = Math.round((totalCost + Number(data.cost)) * 100) / 100;
    if (Number.isFinite(Number(data.balance_remaining))) balanceRemaining = Number(data.balance_remaining);
    remaining -= chunkCount;
  }

  if (keys.length !== totalCount || new Set(keys).size !== totalCount) {
    const err = new Error('Eon Reseller returned duplicate or incomplete keys');
    err.code = 'EON_DUPLICATE_KEYS';
    err.partialKeys = keys.slice();
    throw err;
  }

  return {
    ok: true,
    productId: cleanProductId,
    type: cleanType,
    keys,
    totalCost,
    balanceRemaining,
    providerOrderIds,
  };
}

async function manageLicense(action, licenseKey, { fetchImpl = fetch } = {}) {
  const cfg = getConfig();
  if (!cfg.apiKey) {
    return { ok: false, status: 503, error: 'EON_RESELLER_API_KEY is not configured.' };
  }
  const cleanAction = String(action || '').trim().toLowerCase();
  const cleanKey = String(licenseKey || '').trim();
  if (!VALID_LICENSE_ACTIONS.has(cleanAction)) {
    return { ok: false, status: 400, error: 'Invalid license action (allowed: hwid-reset, pause, unpause, delete).' };
  }
  if (!cleanKey || cleanKey.length > 200) {
    return { ok: false, status: 400, error: 'Valid license_key is required.' };
  }

  try {
    const resp = await fetchImpl(`${cfg.baseUrl}/api/v1/reseller/api/license/${cleanAction}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': cfg.apiKey,
      },
      body: JSON.stringify({ license_key: cleanKey }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let data = null;
    try { data = await resp.json(); } catch { data = null; }
    if (!resp.ok || (data && data.status && data.status !== 'ok' && data.ok === false)) {
      return {
        ok: false,
        status: resp.status || 502,
        error: (data && (data.error || data.message || data.detail)) || `Eon API HTTP ${resp.status}`,
        data,
      };
    }
    return { ok: true, status: resp.status, data };
  } catch (err) {
    return { ok: false, status: 502, error: err.message || 'Eon API request failed' };
  }
}

module.exports = {
  VALID_EON_TYPES,
  VALID_LICENSE_ACTIONS,
  getConfig,
  isConfigured,
  isEonRoute,
  isEonItem,
  isEonProduct,
  getEonProductIdForItem,
  mapVariantToEonType,
  isInsufficientBalanceError,
  deliverKeys,
  manageLicense,
  hwidResetLicense: (key, opts) => manageLicense('hwid-reset', key, opts),
  pauseLicense: (key, opts) => manageLicense('pause', key, opts),
  unpauseLicense: (key, opts) => manageLicense('unpause', key, opts),
  deleteLicense: (key, opts) => manageLicense('delete', key, opts),
};
