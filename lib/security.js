'use strict';

const crypto = require('crypto');
const path = require('path');

const IS_PROD = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// 1. Cryptographically Secure IDs, Keys & Secrets
// ---------------------------------------------------------------------------
function getSigningSecret() {
  return (
    process.env.APP_SIGNING_SECRET ||
    process.env.ADMIN_ENCRYPTION_KEY ||
    crypto
      .createHash('sha256')
      .update(`coreshop-sign:${process.env.SUPABASE_URL || ''}:${process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || 'dev'}`)
      .digest('hex')
  );
}

function genOrderId() {
  return `ORD-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
}

function genInvoiceNumber() {
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  return `INV-${ymd}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

const KEY_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genLicenseKey(prefix = 'CORE') {
  const seg = (n = 4) => {
    const b = crypto.randomBytes(n);
    let out = '';
    for (let i = 0; i < n; i++) out += KEY_CHARS[b[i] % KEY_CHARS.length];
    return out;
  };
  return `${prefix}-${seg(4)}-${seg(4)}-${seg(4)}`;
}

function genSessionId() {
  return crypto.randomBytes(24).toString('hex');
}

function genCsrfToken() {
  return crypto.randomBytes(24).toString('hex');
}

function timingSafeEq(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ---------------------------------------------------------------------------
// 2. Security Headers & Cookies
// ---------------------------------------------------------------------------
function isSecureRequest(req) {
  if (IS_PROD) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto === 'https' || Boolean(req.socket && req.socket.encrypted);
}

function applySecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https://api.qrserver.com https:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );
  if (isSecureRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function appendCookie(res, cookieStr) {
  const prev = res.getHeader('Set-Cookie');
  const merged = prev ? (Array.isArray(prev) ? prev.concat([cookieStr]) : [prev, cookieStr]) : [cookieStr];
  res.setHeader('Set-Cookie', merged);
}

function buildCookie(name, value, { req, httpOnly = true, sameSite = 'Lax', maxAge = 2592000, path: cookiePath = '/' } = {}) {
  const parts = [
    `${name}=${encodeURIComponent(value || '')}`,
    `Path=${cookiePath}`,
    `SameSite=${sameSite}`,
    `Max-Age=${maxAge}`,
  ];
  if (httpOnly) parts.push('HttpOnly');
  if (req && isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

// ---------------------------------------------------------------------------
// 3. CSRF Protection (Double-Submit Cookie + Same-Origin Verification)
// ---------------------------------------------------------------------------
function ensureCsrfCookie(req, res, cookies) {
  if (cookies.core_csrf && /^[a-f0-9]{48}$/.test(cookies.core_csrf)) {
    return cookies.core_csrf;
  }
  const tok = genCsrfToken();
  appendCookie(res, buildCookie('core_csrf', tok, { req, httpOnly: false, sameSite: 'Strict', maxAge: 86400 * 7 }));
  return tok;
}

function verifyCsrf(req, cookies) {
  // Check Origin/Referer when present
  const host = String(req.headers.host || '').toLowerCase();
  const origin = String(req.headers.origin || '').toLowerCase();
  const referer = String(req.headers.referer || '').toLowerCase();
  if (origin) {
    try {
      const u = new URL(origin);
      if (u.host.toLowerCase() !== host) return { ok: false, reason: 'Cross-origin request blocked.' };
    } catch {
      return { ok: false, reason: 'Invalid Origin header.' };
    }
  } else if (referer) {
    try {
      const u = new URL(referer);
      if (u.host.toLowerCase() !== host) return { ok: false, reason: 'Cross-origin referer blocked.' };
    } catch {
      return { ok: false, reason: 'Invalid Referer header.' };
    }
  }

  const cookieTok = cookies.core_csrf || '';
  const headerTok = String(req.headers['x-csrf-token'] || '');
  if (!cookieTok || !headerTok || !timingSafeEq(cookieTok, headerTok)) {
    return { ok: false, reason: 'Missing or invalid CSRF token.' };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// 4. Sliding-Window Rate Limiter & Login Account Lockout
// ---------------------------------------------------------------------------
const rateBuckets = new Map();
const loginFailures = new Map();

function checkRateLimit(bucketKey, maxRequests, windowMs) {
  const now = Date.now();
  let arr = rateBuckets.get(bucketKey);
  if (!arr) {
    arr = [];
    rateBuckets.set(bucketKey, arr);
  }
  const cutoff = now - windowMs;
  while (arr.length && arr[0] <= cutoff) arr.shift();
  if (arr.length >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((arr[0] + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  arr.push(now);
  return { allowed: true, remaining: maxRequests - arr.length };
}

function isAccountLocked(email) {
  const key = String(email || '').trim().toLowerCase();
  const rec = loginFailures.get(key);
  if (!rec) return { locked: false };
  if (rec.lockedUntil && Date.now() < rec.lockedUntil) {
    return { locked: true, retryAfterSec: Math.ceil((rec.lockedUntil - Date.now()) / 1000) };
  }
  if (rec.lockedUntil && Date.now() >= rec.lockedUntil) {
    loginFailures.delete(key);
  }
  return { locked: false };
}

function recordLoginFailure(email) {
  const key = String(email || '').trim().toLowerCase();
  if (!key) return;
  const now = Date.now();
  const rec = loginFailures.get(key) || { count: 0, firstAt: now, lockedUntil: 0 };
  if (now - rec.firstAt > 15 * 60 * 1000) {
    rec.count = 0;
    rec.firstAt = now;
  }
  rec.count += 1;
  if (rec.count >= 5) {
    rec.lockedUntil = now + 15 * 60 * 1000;
  }
  loginFailures.set(key, rec);
}

function clearLoginFailures(email) {
  loginFailures.delete(String(email || '').trim().toLowerCase());
}

// Periodic cleanup of expired rate buckets
setInterval(() => {
  const now = Date.now();
  for (const [k, arr] of rateBuckets.entries()) {
    if (!arr.length || now - arr[arr.length - 1] > 30 * 60 * 1000) rateBuckets.delete(k);
  }
  for (const [k, rec] of loginFailures.entries()) {
    if (rec.lockedUntil && now > rec.lockedUntil) loginFailures.delete(k);
  }
}, 5 * 60 * 1000).unref();

// ---------------------------------------------------------------------------
// 5. Static File Allowlist / Denylist (Blocks .env, data/, lib/, Discord/, loaders/)
// ---------------------------------------------------------------------------
const BLOCKED_TOP_DIRS = new Set(['data', 'lib', 'supabase', 'discord', 'private', 'node_modules', 'slickcheats-bot', 'scripts']);
const BLOCKED_EXACT_FILES = new Set([
  'server.js',
  'package.json',
  'package-lock.json',
  'skills-lock.json',
  'coreshop_master_prompt.md',
  '.env',
  '.env.example',
  '.gitignore',
]);

function isSafeStaticPath(rootDir, pathname) {
  if (!pathname || pathname.includes('\0')) return { safe: false };
  const normalized = path.posix.normalize(String(pathname).replace(/\\/g, '/'));
  const parts = normalized.split('/').filter(Boolean);

  // Block any dotfile or dot-directory segment (.env, .git, .htaccess, etc.)
  for (const seg of parts) {
    if (seg.startsWith('.') || /[: .]$/.test(seg) || seg.includes(':')) return { safe: false };
  }

  if (parts.length > 0) {
    const first = parts[0].toLowerCase();
    if (BLOCKED_TOP_DIRS.has(first)) return { safe: false };
    if (parts.length === 1 && BLOCKED_EXACT_FILES.has(first)) return { safe: false };
    // Private digital downloads (uploads/loaders/) MUST only be served via signed download tokens
    if (first === 'uploads' && parts[1] && parts[1].toLowerCase() === 'loaders') return { safe: false };
  }

  const resolvedRoot = path.resolve(rootDir);
  const resolved = path.resolve(resolvedRoot, ...parts);
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + path.sep)) {
    return { safe: false };
  }
  return { safe: true, resolved };
}

// ---------------------------------------------------------------------------
// 6. Open-Redirect Guard & Error Sanitizer
// ---------------------------------------------------------------------------
function safeRedirect(target, fallback = '/') {
  const s = String(target || '').trim();
  if (!s.startsWith('/') || s.startsWith('//') || s.startsWith('/\\') || /[\r\n]/.test(s)) {
    return fallback;
  }
  return s;
}

function safeErrorMessage(err, fallback = 'An internal error occurred.') {
  if (!IS_PROD && err && err.message) return String(err.message).slice(0, 240);
  return fallback;
}

// ---------------------------------------------------------------------------
// 7. Signed, Expiring, Single-User Digital Download Tokens
// ---------------------------------------------------------------------------
function signDownloadToken({ orderId, userId, file, expMs }) {
  const payload = Buffer.from(
    JSON.stringify({
      o: String(orderId),
      u: String(userId || ''),
      f: path.basename(String(file || '')),
      e: Number(expMs || Date.now() + 15 * 60 * 1000),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyDownloadToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return { ok: false, error: 'Invalid download token.' };
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  if (!timingSafeEq(sig, expected)) return { ok: false, error: 'Invalid download signature.' };
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.o || !data.f || !data.e) return { ok: false, error: 'Malformed download token.' };
    if (Date.now() > Number(data.e)) return { ok: false, error: 'Download link has expired.' };
    return { ok: true, orderId: data.o, userId: data.u, file: path.basename(data.f), exp: data.e };
  } catch {
    return { ok: false, error: 'Corrupted download token.' };
  }
}

// ---------------------------------------------------------------------------
// 8. Payment Webhook Signature Verification (HMAC-SHA256 + Timestamp Check)
// ---------------------------------------------------------------------------
function verifyWebhookSignature(rawBodyBuf, signatureHeader, timestampHeader, secret) {
  if (!secret || !String(secret).trim()) {
    return { ok: false, error: 'Payment webhook secret is not configured.' };
  }
  const sigRaw = String(signatureHeader || '').trim().replace(/^sha256=/i, '');
  if (!sigRaw || !/^[a-f0-9]{64}$/i.test(sigRaw)) {
    return { ok: false, error: 'Missing or malformed webhook signature.' };
  }
  const ts = parseInt(String(timestampHeader || ''), 10);
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) {
    return { ok: false, error: 'Missing or expired webhook timestamp.' };
  }
  const signedPayload = Buffer.concat([Buffer.from(`${ts}.`, 'utf8'), Buffer.isBuffer(rawBodyBuf) ? rawBodyBuf : Buffer.from(String(rawBodyBuf || ''), 'utf8')]);
  const expected = crypto.createHmac('sha256', String(secret).trim()).update(signedPayload).digest('hex');
  if (!timingSafeEq(sigRaw.toLowerCase(), expected.toLowerCase())) {
    return { ok: false, error: 'Webhook signature verification failed.' };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// 9. Minimal Zero-Dependency PDF Invoice Generator (%PDF-1.4)
// ---------------------------------------------------------------------------
function pdfEscape(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function generateInvoicePdf(order) {
  const lines = [
    'SLICKCHEATS - OFFICIAL INVOICE',
    '============================================================',
    `Invoice Number:  ${order.invoiceNumber || order.orderId}`,
    `Order ID:        ${order.orderId}`,
    `Status:          ${String(order.status || 'pending').toUpperCase()}`,
    `Issued At:       ${new Date(order.createdAt || Date.now()).toISOString()}`,
    order.paidAt ? `Paid At:         ${new Date(order.paidAt).toISOString()}` : `Expires At:      ${new Date(order.expiresAt || Date.now()).toISOString()}`,
    `Customer Email:  ${order.email || '-'}`,
    `Customer Name:   ${order.username || 'Customer'}`,
    `Payment Method:  ${order.paymentMethodLabel || order.paymentMethod || '-'}`,
    '------------------------------------------------------------',
    'ITEMS',
    ...(order.items || []).map(
      (it, i) =>
        `${i + 1}. ${it.title} (${it.variantLabel || 'Standard'}) x${it.qty || 1}  -  EUR ${(Number(it.lineTotalEur || 0)).toFixed(2)}`
    ),
    '------------------------------------------------------------',
    `Subtotal:        EUR ${(Number(order.subEur || 0)).toFixed(2)}`,
    `Discount:       -EUR ${(Number(order.discEur || 0)).toFixed(2)}${order.coupon ? ` (${order.coupon})` : ''}`,
    `Tax (${Number(order.taxRatePct || 0).toFixed(1)}%):      EUR ${(Number(order.taxEur || 0)).toFixed(2)}`,
    `TOTAL DUE:       EUR ${(Number(order.totalEur || 0)).toFixed(2)} (${order.currency || 'EUR'})`,
    '============================================================',
    order.status === 'paid'
      ? 'Payment confirmed. Digital access & license keys are active.'
      : 'Invoice awaiting confirmed payment. No digital items delivered yet.',
  ];

  let stream = 'BT\n/F1 11 Tf\n48 760 Td\n15 TL\n';
  for (const ln of lines) {
    stream += `(${pdfEscape(ln)}) Tj T*\n`;
  }
  stream += 'ET\n';

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}endstream endobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

// ---------------------------------------------------------------------------
// 10. Signed Guest Order Access Token + Transactional Email Dispatch (Resend)
// ---------------------------------------------------------------------------
function signOrderAccessToken(orderId, email) {
  const payload = `order-access:${String(orderId || '').toUpperCase()}:${String(email || '').trim().toLowerCase()}`;
  return crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('hex').slice(0, 32);
}

function verifyOrderAccessToken(orderId, email, token) {
  const clean = String(token || '').trim();
  if (!clean || clean.length !== 32) return false;
  return timingSafeEq(signOrderAccessToken(orderId, email), clean);
}

const DEFAULT_EMAIL_FROM = 'SlickCheats <orders@slickcheats.com>';

async function sendTransactionalEmail({ to, subject, html = '', template = null, attachments = [] }) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const envFrom = (process.env.EMAIL_FROM || '').trim();
  const fromAddr = (!envFrom || envFrom.includes('.local')) ? DEFAULT_EMAIL_FROM : envFrom;
  const cleanTo = String(to || '').trim();

  const logEntry = {
    ts: new Date().toISOString(),
    to: cleanTo,
    subject,
    templateId: template && template.id ? template.id : null,
    hasPdf: attachments.some((a) => String(a.filename || '').endsWith('.pdf')),
    provider: apiKey ? 'resend' : 'unconfigured',
  };

  if (!cleanTo || !apiKey) {
    logEntry.sent = false;
    logEntry.note = !cleanTo ? 'Missing recipient email.' : 'Missing RESEND_API_KEY.';
    return logEntry;
  }

  const mappedAttachments = attachments.length
    ? attachments.map((a) => ({
        filename: a.filename,
        content: Buffer.isBuffer(a.content) ? a.content.toString('base64') : String(a.content || ''),
      }))
    : undefined;

  const postToResend = async (payload) => {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const text = await resp.text().catch(() => '');
    return { ok: resp.ok, status: resp.status, text };
  };

  try {
    let result;
    if (template && template.id) {
      result = await postToResend({
        from: fromAddr,
        to: [cleanTo],
        subject,
        template: {
          id: template.id,
          variables: template.variables || {},
        },
        ...(mappedAttachments ? { attachments: mappedAttachments } : {}),
      });
      // Automatic fallback to inline HTML if Resend template is unavailable/draft
      if (!result.ok && html) {
        console.warn(`[Resend template ${template.id}] HTTP ${result.status}, falling back to HTML:`, result.text.slice(0, 200));
        result = await postToResend({
          from: fromAddr,
          to: [cleanTo],
          subject,
          html,
          ...(mappedAttachments ? { attachments: mappedAttachments } : {}),
        });
        logEntry.usedFallbackHtml = true;
      }
    } else {
      result = await postToResend({
        from: fromAddr,
        to: [cleanTo],
        subject,
        html,
        ...(mappedAttachments ? { attachments: mappedAttachments } : {}),
      });
    }
    logEntry.sent = result.ok;
    logEntry.httpStatus = result.status;
    if (!result.ok) {
      logEntry.error = result.text.slice(0, 300);
      console.warn(`[Resend email] HTTP ${result.status} to ${cleanTo}:`, logEntry.error);
    }
  } catch (err) {
    logEntry.sent = false;
    logEntry.error = err.message;
    console.warn(`[Resend email] Error to ${cleanTo}:`, err.message);
  }

  return logEntry;
}

module.exports = {
  IS_PROD,
  getSigningSecret,
  genOrderId,
  genInvoiceNumber,
  genLicenseKey,
  genSessionId,
  genCsrfToken,
  timingSafeEq,
  isSecureRequest,
  applySecurityHeaders,
  appendCookie,
  buildCookie,
  ensureCsrfCookie,
  verifyCsrf,
  checkRateLimit,
  isAccountLocked,
  recordLoginFailure,
  clearLoginFailures,
  isSafeStaticPath,
  safeRedirect,
  safeErrorMessage,
  signDownloadToken,
  verifyDownloadToken,
  verifyWebhookSignature,
  generateInvoicePdf,
  signOrderAccessToken,
  verifyOrderAccessToken,
  sendTransactionalEmail,
};
