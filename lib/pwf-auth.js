'use strict';

const VALID_PWF_TYPES = new Set(['hours', 'days', 'weeks', 'lifetime']);
const VALID_PWF_ACTIONS = new Set(['lookup', 'reset-hwid', 'pause', 'resume', 'ban', 'unban', 'add-time', 'delete']);
const MAX_COUNT_PER_REQUEST = 20;
const REQUEST_TIMEOUT_MS = 15000;

function normalizeRoute(route) {
  const s = String(route || '').trim().toLowerCase();
  if (!s) return '';
  const withLead = s.startsWith('/') ? s : `/${s}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

function getConfig() {
  const apiKey = String(process.env.PWF_AUTH_API_KEY || '').trim();
  const baseUrl = String(process.env.PWF_AUTH_BASE_URL || 'https://pwfauth.com').trim().replace(/\/+$/, '');
  const spooferRoute = normalizeRoute(process.env.PWF_SPOOFER_ROUTE || '/store/spoofers/temporary-spoofer/');
  const maxDevices = Math.max(1, parseInt(process.env.PWF_AUTH_MAX_DEVICES || '1', 10) || 1);

  const routes = new Set();
  if (spooferRoute) routes.add(spooferRoute);

  const extraRoutes = String(process.env.PWF_AUTH_ROUTES || '').trim();
  if (extraRoutes) {
    for (const part of extraRoutes.split(',')) {
      const n = normalizeRoute(part);
      if (n) routes.add(n);
    }
  }

  return { apiKey, baseUrl, spooferRoute, maxDevices, routes };
}

function isConfigured() {
  const { apiKey } = getConfig();
  return Boolean(apiKey && apiKey.length >= 12 && !/^YOUR_/i.test(apiKey));
}

function isPwfRoute(route) {
  const { routes } = getConfig();
  const norm = normalizeRoute(route);
  if (!norm) return false;
  if (routes.has(norm)) return true;
  for (const mapped of routes) {
    const slugPart = mapped.split('/').filter(Boolean).pop();
    if (slugPart && norm.endsWith(`/${slugPart}/`)) return true;
  }
  return false;
}

function isPwfItem(item) {
  if (!item) return false;
  if (item.id && String(item.id).includes('::addon::')) return false;
  return isPwfRoute(item.route);
}

function isPwfProduct(prod) {
  if (!prod) return false;
  if (isPwfRoute(prod.route)) return true;
  const slug = String(prod.slug || '').trim().toLowerCase();
  if (!slug) return false;
  const { routes } = getConfig();
  for (const mapped of routes) {
    const mappedSlug = mapped.split('/').filter(Boolean).pop();
    if (slug === mappedSlug) return true;
  }
  return false;
}

/**
 * Strictly maps a storefront variant label (e.g. "1 Day", "3 Days", "1 Week", "1 Month", "3 Months", "Lifetime")
 * to a pwfauth.com POST /api/v1/keys payload plan. Returns null if unrecognized (fail-closed).
 */
function mapVariantToPwfPlan(variantLabel) {
  const norm = String(variantLabel || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');

  if (!norm) return null;

  if (['daily', '1 day', '1day', '1 d', '1d', 'day', '24h', '24 hours', '24 hour'].includes(norm)) {
    return { type: 'days', duration: 1 };
  }
  if (['3day', '3 days', '3 day', '3days', '3 d', '3d', '72h', '72 hours', '72 hour'].includes(norm)) {
    return { type: 'days', duration: 3 };
  }
  if (['weekly', '1 week', '1week', '1 w', '1w', 'week', '7 days', '7 day', '7days', '7d'].includes(norm)) {
    return { type: 'days', duration: 7 };
  }
  if (['monthly', '1 month', '1month', '1 m', '1m', 'month', '30 days', '30 day', '30days', '30d'].includes(norm)) {
    return { type: 'days', duration: 30 };
  }
  if (['3 months', '3 month', '3months', '3m', '90 days', '90 day', '90days', '90d', 'quarterly'].includes(norm)) {
    return { type: 'days', duration: 90 };
  }
  if (['yearly', '1 year', '1year', '1 y', '1y', 'year', '365 days', '365d', '12 months', '12 month'].includes(norm)) {
    return { type: 'days', duration: 365 };
  }
  if (['lifetime', 'life', 'perm', 'permanent', 'forever'].includes(norm)) {
    return { type: 'lifetime', duration: 0 };
  }

  return null;
}

async function generateKeys({ type, duration = 0, count = 1, maxDevices, note = '', fetchImpl = fetch }) {
  const cfg = getConfig();
  if (!cfg.apiKey) {
    throw new Error('PWF_AUTH_API_KEY is not configured');
  }
  const cleanType = String(type || '').trim().toLowerCase();
  const totalCount = parseInt(count, 10);
  const devices = Math.max(1, parseInt(maxDevices ?? cfg.maxDevices, 10) || 1);

  if (!VALID_PWF_TYPES.has(cleanType)) {
    throw new Error(`Unsupported PwfAuth key type: ${cleanType}`);
  }
  if (!Number.isInteger(totalCount) || totalCount < 1 || totalCount > 50) {
    throw new Error(`Invalid PwfAuth key count: ${count}`);
  }
  if (cleanType !== 'lifetime') {
    const dur = parseInt(duration, 10);
    if (!Number.isInteger(dur) || dur < 1) {
      throw new Error(`Invalid PwfAuth duration for type ${cleanType}: ${duration}`);
    }
  }

  const allKeys = [];
  let remaining = totalCount;

  while (remaining > 0) {
    const batchCount = Math.min(remaining, MAX_COUNT_PER_REQUEST);
    const payload = {
      count: batchCount,
      type: cleanType,
      max_devices: devices,
    };
    if (cleanType !== 'lifetime') {
      payload.duration = parseInt(duration, 10);
    }
    if (note) {
      payload.note = String(note).slice(0, 160);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let resp;
    let rawText = '';
    try {
      resp = await fetchImpl(`${cfg.baseUrl}/api/v1/keys`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      rawText = await resp.text();
    } catch (err) {
      const wrapped = new Error(`PwfAuth network error: ${err && err.name === 'AbortError' ? 'timeout' : (err && err.message) || 'request failed'}`);
      wrapped.partialKeys = allKeys.slice();
      wrapped.isPwfDeliveryError = true;
      throw wrapped;
    } finally {
      clearTimeout(timer);
    }

    let data = null;
    try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }

    if (!resp.ok || !data || data.success !== true || !Array.isArray(data.keys) || data.keys.length !== batchCount) {
      const apiMsg = (data && (data.error || data.message || data.detail)) || rawText.slice(0, 200) || `HTTP ${resp.status}`;
      const err = new Error(`PwfAuth key generation failed: ${apiMsg}`);
      err.httpStatus = resp.status;
      err.apiError = apiMsg;
      err.partialKeys = allKeys.slice();
      err.isPwfDeliveryError = true;
      throw err;
    }

    const batchKeys = data.keys
      .map((k) => (typeof k === 'string' ? k.trim() : String((k && k.key) || '').trim()))
      .filter(Boolean);
    if (batchKeys.length !== batchCount) {
      const err = new Error('PwfAuth returned incomplete key list');
      err.partialKeys = allKeys.slice();
      err.isPwfDeliveryError = true;
      throw err;
    }

    allKeys.push(...batchKeys);
    remaining -= batchCount;
  }

  return {
    keys: allKeys,
    type: cleanType,
    duration: cleanType === 'lifetime' ? 0 : parseInt(duration, 10),
    maxDevices: devices,
  };
}

async function manageKey(action, licenseKey, { days, fetchImpl = fetch } = {}) {
  const cfg = getConfig();
  if (!cfg.apiKey) return { ok: false, status: 500, error: 'PWF_AUTH_API_KEY is not configured' };

  const cleanAction = String(action || '').trim().toLowerCase();
  const cleanKey = String(licenseKey || '').trim();
  if (!VALID_PWF_ACTIONS.has(cleanAction)) return { ok: false, status: 400, error: `Invalid PwfAuth action: ${cleanAction}` };
  if (!cleanKey || cleanKey.length > 128) return { ok: false, status: 400, error: 'Invalid license key' };

  const encKey = encodeURIComponent(cleanKey);
  let method = 'POST';
  let url = `${cfg.baseUrl}/api/v1/keys/${encKey}/${cleanAction}`;
  let headers = { Authorization: `Bearer ${cfg.apiKey}`, Accept: 'application/json' };
  let body;

  if (cleanAction === 'lookup') {
    method = 'GET';
    url = `${cfg.baseUrl}/api/v1/keys/${encKey}`;
  } else if (cleanAction === 'delete') {
    method = 'DELETE';
    url = `${cfg.baseUrl}/api/v1/keys/${encKey}`;
  } else if (cleanAction === 'add-time') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = `days=${encodeURIComponent(String(parseInt(days, 10) || 1))}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const resp = await fetchImpl(url, { method, headers, body, signal: controller.signal });
    const text = await resp.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
    if (!resp.ok) {
      return { ok: false, status: resp.status, error: (data && (data.error || data.message)) || `HTTP ${resp.status}`, data };
    }
    return { ok: true, status: resp.status, data };
  } catch (err) {
    return { ok: false, status: 502, error: err && err.name === 'AbortError' ? 'PwfAuth request timed out' : ((err && err.message) || 'Network error') };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  VALID_PWF_TYPES,
  VALID_PWF_ACTIONS,
  getConfig,
  isConfigured,
  isPwfRoute,
  isPwfItem,
  isPwfProduct,
  mapVariantToPwfPlan,
  generateKeys,
  manageKey,
};
