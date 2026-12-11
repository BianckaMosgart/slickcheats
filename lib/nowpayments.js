'use strict';

const { createHmac, timingSafeEqual } = require('node:crypto');

const currencies = Object.freeze({ LTC: 'ltc', SOL: 'sol', USDT: 'usdterc20', ETH: 'eth', BTC: 'btc' });
const webhookPath = '/api/webhooks/nowpayments';
const paymentId = (value) => {
  const id = String(value ?? '');
  return /^\d{1,30}$/.test(id) && (typeof value !== 'number' || Number.isSafeInteger(value)) ? id : '';
};

function sortedJson(value) {
  if (Array.isArray(value)) return '[' + value.map(sortedJson).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort()
      .map((key) => JSON.stringify(key) + ':' + sortedJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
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
    });
    const result = await response.json();
    if (!response.ok) {
      const error = new Error('NOWPayments request failed');
      error.belowMinimum = result?.code === 'AMOUNT_MINIMAL_ERROR';
      throw error;
    }
    return result;
  }

  async function createPayment({ orderId, totalEur, coin }) {
    const payCurrency = currencies[coin];
    if (!payCurrency) throw new Error('Unsupported crypto currency');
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
    const amount = String(payment.pay_amount ?? '');
    const memo = String(payment.payin_extra_id ?? '');
    if (!id || !/^[a-zA-Z0-9:_-]{12,160}$/.test(address)
        || !/^\d+(?:\.\d+)?$/.test(amount) || !(Number(amount) > 0) || !Number.isFinite(Number(amount))
        || memo.length > 120 || payment.order_id !== orderId || payment.pay_currency !== payCurrency
        || payment.price_currency !== 'eur' || Number(payment.price_amount) !== totalEur) {
      throw new Error('Invalid NOWPayments payment response');
    }

    return {
      provider: 'nowpayments', mode, paymentId: id, payCurrency, address,
      expectedAmount: amount, memo, quoteExpiresAt: Date.parse(payment.expiration_estimate_date) || null,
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
    const received = Number(payment.actually_paid);
    const expected = Number(meta.expectedAmount);
    const status = payment.payment_status;
    const fullAmount = Number.isFinite(received) && expected > 0 && received >= expected;
    if (status === 'finished' && fullAmount) return { status: 'finished', received };
    if (status === 'partially_paid' || (status === 'finished' && !fullAmount)) {
      return { status: 'underpaid', received: Number.isFinite(received) ? received : 0 };
    }
    if (['confirming', 'confirmed', 'sending'].includes(status)) return { status: 'detected' };
    if (['failed', 'expired', 'refunded'].includes(status)) return { status: 'expired', providerStatus: status };
    return { status: 'pending' };
  }

  return { enabled, createPayment, verifyIpn, getPayment };
}

module.exports = { createNowPayments, currencies, paymentId, webhookPath };
