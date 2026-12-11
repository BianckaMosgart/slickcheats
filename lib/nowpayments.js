'use strict';

const { createHmac, timingSafeEqual } = require('node:crypto');

const currencies = Object.freeze({ LTC: 'ltc', SOL: 'sol', USDT: 'usdterc20', ETH: 'eth', BTC: 'btc' });
const webhookPath = '/api/webhooks/nowpayments';
const paymentId = (value) => {
  const id = String(value ?? '');
  return /^\d{1,30}$/.test(id) && (typeof value !== 'number' || Number.isSafeInteger(value)) ? id : '';
};

function providerError(code, status = null, field = null) {
  const error = new Error('NOWPayments request failed');
  error.nowPaymentsCode = code;
  error.nowPaymentsStatus = status;
  error.nowPaymentsField = field;
  error.belowMinimum = code === 'AMOUNT_MINIMAL_ERROR';
  return error;
}

function sortedJson(value) {
  if (Array.isArray(value)) return '[' + value.map(sortedJson).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort()
      .map((key) => JSON.stringify(key) + ':' + sortedJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function cryptoAmount(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const match = /^(\d{1,24})(?:\.(\d{1,24}))?(?:e([+-]?\d{1,2}))?$/i.exec(String(value));
  if (!match) return null;
  const [, whole, fraction = '', exponent = '0'] = match;
  const digits = (whole + fraction).replace(/0+$/, '');
  if (!digits) return { units: 0n, text: '0' };
  const scale = 18 + Number(exponent) + whole.length - digits.length;
  if (scale < 0 || scale > 42) return null;
  const units = BigInt(digits) * 10n ** BigInt(scale);
  const normalized = units.toString().padStart(19, '0');
  const decimal = normalized.slice(-18).replace(/0+$/, '');
  return { units, text: normalized.slice(0, -18) + (decimal ? '.' + decimal : '') };
}

function createNowPayments({ apiKey, ipnSecret, siteUrl, sandbox = false, sandboxCase, fetchImpl = fetch }) {
  const base = sandbox ? 'https://api-sandbox.nowpayments.io/v1' : 'https://api.nowpayments.io/v1';
  const mode = sandbox ? 'sandbox' : 'live';
  let callbackUrl;
  try {
    const url = new URL(webhookPath, siteUrl);
    if (url.protocol === 'https:' && !url.username && !url.password) callbackUrl = url.href;
  } catch {}

  const enabled = Boolean(apiKey && ipnSecret && callbackUrl);

  async function request(resource, body) {
    if (!enabled) throw new Error('NOWPayments is not configured');
    const response = await fetchImpl(base + resource, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-api-key': apiKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    }).catch(() => { throw providerError('NETWORK_ERROR'); });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const code = typeof result?.code === 'string' && /^[A-Z][A-Z_]{1,48}$/.test(result.code)
        ? result.code : 'HTTP_ERROR';
      throw providerError(code, response.status);
    }
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw providerError('INVALID_JSON', response.status);
    return result;
  }

  async function createPayment({ orderId, totalEur, coin }) {
    const payCurrency = currencies[coin];
    if (!payCurrency) throw new Error('Unsupported crypto currency');
    if (!sandbox && enabled) {
      const params = new URLSearchParams({
        currency_from: payCurrency, fiat_equivalent: 'eur', is_fixed_rate: 'true',
      });
      // If the estimate is unavailable, the create endpoint still enforces the minimum.
      const quote = await request('/min-amount?' + params).catch(() => null);
      const minimum = Number(quote?.fiat_equivalent);
      if (Number.isFinite(minimum) && minimum > 0 && totalEur < minimum) {
        const error = providerError('AMOUNT_MINIMAL_ERROR');
        error.minimumEur = Math.ceil(minimum * 100) / 100;
        throw error;
      }
    }
    const payload = {
      price_amount: totalEur,
      price_currency: 'eur',
      pay_currency: payCurrency,
      order_id: orderId,
      ipn_callback_url: callbackUrl,
      is_fixed_rate: true,
    };
    if (sandbox && sandboxCase) payload.case = sandboxCase;
    const payment = await request('/payment', payload);
    const id = paymentId(payment.payment_id);
    const address = String(payment.pay_address || '');
    const amount = cryptoAmount(payment.pay_amount);
    const memo = String(payment.payin_extra_id ?? '');
    const invalidField = Object.entries({
      payment_id: Boolean(id),
      pay_address: /^[a-zA-Z0-9:_-]{12,160}$/.test(address),
      pay_amount: amount !== null && amount.units > 0n,
      payin_extra_id: memo.length <= 120,
      order_id: payment.order_id === orderId,
      pay_currency: payment.pay_currency === payCurrency,
      price_currency: payment.price_currency === 'eur',
      price_amount: Number(payment.price_amount) === totalEur,
    }).find(([, valid]) => !valid)?.[0];
    if (invalidField) throw providerError('INVALID_PAYMENT_RESPONSE', null, invalidField);

    return {
      provider: 'nowpayments', mode, paymentId: id, payCurrency, address,
      expectedAmount: amount.text, memo, quoteExpiresAt: Date.parse(payment.expiration_estimate_date) || null,
    };
  }

  function verifyIpn(payload, signature) {
    if (!enabled || !payload || typeof payload !== 'object' || Array.isArray(payload)
        || typeof signature !== 'string' || !/^[a-f0-9]{128}$/i.test(signature)) return false;
    const expected = createHmac('sha512', ipnSecret).update(sortedJson(payload)).digest();
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
  }

  async function getPayment(order) {
    const meta = order.crypto;
    const id = paymentId(meta?.paymentId);
    if (!id || meta.mode !== mode) throw new Error('NOWPayments payment mode mismatch');
    const payment = await request('/payment/' + id);
    if (paymentId(payment.payment_id) !== id || payment.order_id !== order.orderId
        || payment.price_currency !== 'eur' || Number(payment.price_amount) !== order.totalEur
        || payment.pay_currency !== meta.payCurrency || payment.pay_address !== meta.address) {
      throw new Error('NOWPayments payment does not match stored order');
    }
    const status = payment.payment_status;
    if (status === 'wrong_asset_confirmed'
        || (payment.actually_paid_currency && payment.actually_paid_currency !== meta.payCurrency)) {
      return { status: 'wrong_asset' };
    }
    const received = cryptoAmount(payment.actually_paid);
    const expected = cryptoAmount(meta.expectedAmount);
    const providerAmount = cryptoAmount(payment.pay_amount);
    const fullAmount = received && expected && providerAmount && expected.units > 0n
      && providerAmount.units > 0n && received.units >= expected.units && received.units >= providerAmount.units;
    if (status === 'finished' && fullAmount) return { status: 'finished', received: received.text };
    if (status === 'partially_paid' || (status === 'finished' && !fullAmount)) {
      return { status: 'underpaid', received: received?.text || '0' };
    }
    if (['confirming', 'confirmed', 'sending'].includes(status)) return { status: 'detected' };
    if (['failed', 'expired', 'refunded'].includes(status)) return { status: 'expired', providerStatus: status };
    return { status: 'pending' };
  }

  return { enabled, createPayment, verifyIpn, getPayment };
}

module.exports = { createNowPayments, currencies, paymentId, webhookPath };
