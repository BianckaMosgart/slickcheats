'use strict';

const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { readFileSync } = require('node:fs');
const http = require('node:http');
const { createRequire } = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { createNowPayments } = require('../lib/nowpayments');

const key = 'fixture-key';
const secret = 'fixture-ipn-secret';
const site = 'https://shop.example';
const orderId = 'ORD-0123456789ABCDEF';
const address = '0x1111111111111111111111111111111111111111';
const quoted = {
  order_id: orderId, payment_id: '4123456789', pay_address: address, pay_currency: 'usdterc20',
  pay_amount: '10.800001', price_amount: 10, price_currency: 'eur', payment_status: 'waiting',
};

function sign(payload) {
  return createHmac('sha512', secret)
    .update(JSON.stringify(Object.fromEntries(Object.entries(payload).sort())))
    .digest('hex');
}

test('creates an on-site, server-priced payment and verifies the provider response', async () => {
  let state = quoted;
  const provider = createNowPayments({
    apiKey: key, ipnSecret: secret, siteUrl: site, sandbox: true, sandboxCase: 'success',
    fetchImpl: async (url, opts) => {
      assert.equal(opts.headers['x-api-key'], key);
      if (opts.method === 'POST') {
        assert.equal(url, 'https://api-sandbox.nowpayments.io/v1/payment');
        assert.deepEqual(JSON.parse(opts.body), {
          price_amount: 10, price_currency: 'eur', pay_currency: 'usdterc20',
          order_id: orderId, ipn_callback_url: site + '/api/webhooks/nowpayments',
          is_fixed_rate: true, case: 'success',
        });
      } else {
        assert.equal(url, 'https://api-sandbox.nowpayments.io/v1/payment/4123456789');
      }
      return Response.json(state);
    },
  });
  const crypto = await provider.createPayment({ orderId, totalEur: 10, coin: 'USDT' });
  assert.equal(crypto.address, address);
  assert.equal(crypto.expectedAmount, '10.800001');
  const order = { orderId, totalEur: 10, crypto };
  state = { ...quoted, payment_status: 'finished', actually_paid: 10.8 };
  assert.equal((await provider.getPayment(order)).status, 'underpaid');
  state = { ...state, actually_paid: 10.800001 };
  assert.equal((await provider.getPayment(order)).status, 'finished');
  state = { ...state, pay_currency: 'usdttrc20' };
  await assert.rejects(provider.getPayment(order), /does not match/);
  assert.equal(provider.verifyIpn(quoted, sign(quoted)), true);
  assert.equal(provider.verifyIpn({ ...quoted, price_amount: 1 }, sign(quoted)), false);
  await assert.rejects(createNowPayments({ apiKey: key }).createPayment({ coin: 'USDT' }), /not configured/);
});

test('same-site checkout releases the stocked variant once, after a verified completed payment', async (t) => {
  const csrf = 'a'.repeat(48);
  const sid = 'b'.repeat(48);
  const customer = { Cookie: 'core_csrf=' + csrf + '; hydro_sid=' + sid, 'X-CSRF-Token': csrf };
  const items = [{ id: '/test/::day', title: 'Test Product', route: '/test/', variantLabel: '1 Day', qty: 1, lineTotalEur: 10 }];
  const delivered = [{ ...items[0], key: 'FIXTURE-KEY-FOR-ONE-DAY' }];
  let server;
  let order;
  let stock = false;
  let providerCreates = 0;
  let settlements = 0;
  let issueWrongVariant = false;
  let state = quoted;
  const store = {
    loadCart: async () => items,
    updateCart: async () => {},
    resolveAuthoritativeItems: () => ({ ok: true, items }),
    checkLicenseStock: async () => stock,
    checkIssuedLicenses: async (entry, keys) => entry.orderId === orderId && keys[0]?.variantLabel === '1 Day',
    createPendingOrder: async (input) => {
      assert.equal(input.cryptoDiscountPct, 5);
      const crypto = await input.getCryptoMeta({ orderId, totalEur: 10 });
      order = { ...input, orderId, totalEur: 10, crypto, status: 'pending', invoiceNumber: 'TEST-1',
        expiresAt: Date.now() + 60_000, createdAt: Date.now(), items };
      return { ok: true, order };
    },
    getOrder: async () => order,
    lockOrder: async () => order,
    canAccessOrder: (entry, viewer) => entry.sessionId === viewer.sessionId,
    recordCryptoCheck: async () => {},
    reservePaymentTransaction: async (id, reference) => {
      assert.equal(id, orderId);
      assert.equal(reference, 'nowpayments:' + quoted.payment_id);
      return true;
    },
    markOrderPaid: async (id, metadata) => {
      assert.deepEqual(metadata.issuedItems, delivered);
      order = { ...order, status: 'paid', deliveredItems: metadata.issuedItems };
      return { ok: true, order };
    },
    sanitizeOrderForCustomer: (entry) => ({ items: entry.deliveredItems || entry.items, downloads: [] }),
  };
  const entry = path.resolve(__dirname, '../server.js');
  const localRequire = createRequire(entry);
  const overrides = {
    fs: { ...localRequire('fs'), existsSync: (file) => !String(file).endsWith('.env') && localRequire('fs').existsSync(file) },
    http: { createServer: (handler) => (server = http.createServer(handler)) },
    './lib/security': { ...localRequire('./lib/security'), sendTransactionalEmail: async () => ({}), signOrderAccessToken: () => 'fixture' },
    './lib/db': { createDatabase: () => ({
      runTx: (work) => work(),
      query: async (sql, args) => {
        if (!sql.includes('public.core_settle_order')) return { rows: [] };
        assert.deepEqual(JSON.parse(args[8]), items);
        settlements++;
        const issued = issueWrongVariant ? [{ ...delivered[0], variantLabel: '1 Week' }] : delivered;
        return { rows: [{ settlement: { ok: true, items: issued } }] };
      },
    }) },
    './lib/order-store': { createOrderStore: () => store },
    './lib/admin-routes': { createAdminHandler: () => ({ handle: async () => false, getClientIp: () => 'fixture' }) },
    './lib/shop-storage': { createShopStorage: () => ({ listLoaders: async () => [] }) },
    './lib/shop-catalog': { readShopCatalog: async () => ({ catalog: {}, index: [] }) },
    './lib/affiliate-store': { createAffiliateStore: () => ({ ensureSchema: async () => {}, recordConversion: async () => {} }) },
    './lib/nowpayments': { ...localRequire('./lib/nowpayments'), createNowPayments: (opts) => createNowPayments({
      ...opts,
      fetchImpl: async (url, request) => {
        assert.match(url, /^https:\/\/api-sandbox\.nowpayments\.io\//);
        if (request.method === 'POST') providerCreates++;
        return Response.json(request.method === 'POST' ? quoted : state);
      },
    }) },
  };
  vm.runInNewContext(readFileSync(entry, 'utf8'), {
    __dirname: path.dirname(entry),
    require: (id) => Object.hasOwn(overrides, id) ? overrides[id] : localRequire(id),
    process: { env: { PORT: '0', SITE_URL: site, NOWPAYMENTS_API_KEY: key, NOWPAYMENTS_IPN_SECRET: secret, NOWPAYMENTS_SANDBOX: 'true' } },
    fetch: async () => { throw new Error('Tests may not send outbound requests'); },
    console: { log() {}, warn() {}, error() {} },
    setInterval, URL, Buffer,
  }, { filename: entry });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  if (!server.listening) await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const checkout = () => fetch(origin + '/api/crypto/create-invoice', {
    method: 'POST', headers: customer, body: JSON.stringify({ email: 'buyer@example.test', coin: 'USDT' }),
  });
  const ipn = (payload, signature = sign(payload)) => fetch(origin + '/api/webhooks/nowpayments', {
    method: 'POST', headers: { 'x-nowpayments-sig': signature }, body: JSON.stringify(payload),
  });
  assert.equal((await checkout()).status, 409);
  assert.equal(providerCreates, 0);
  stock = true;
  const creation = await checkout();
  assert.equal(creation.status, 200);
  const { invoice } = await creation.json();
  assert.equal(invoice.invoiceUrl, '/invoice/' + orderId);
  assert.equal(invoice.address, address);
  const pendingHtml = await (await fetch(origin + invoice.invoiceUrl, { headers: customer })).text();
  assert.ok(pendingHtml.includes(address) && pendingHtml.includes('10.800001'));
  assert.ok(!pendingHtml.includes(delivered[0].key));
  state = { ...quoted, payment_status: 'partially_paid', actually_paid: 9 };
  assert.equal((await ipn(state)).status, 200);
  assert.equal(settlements, 0);
  state = { ...quoted, payment_status: 'finished', actually_paid: 10.800001 };
  assert.equal((await ipn(state, '0'.repeat(128))).status, 400);
  assert.equal(settlements, 0);
  issueWrongVariant = true;
  assert.equal((await ipn(state)).status, 503);
  assert.equal(order.status, 'pending');
  issueWrongVariant = false;
  assert.equal((await ipn(state)).status, 200);
  assert.equal((await ipn(state)).status, 200);
  assert.equal(settlements, 2);
  assert.equal((await fetch(origin + '/api/orders/' + orderId)).status, 404);
  const delivery = await (await fetch(origin + '/api/orders/' + orderId, { headers: customer })).json();
  assert.equal(delivery.status, 'confirmed');
  assert.equal(delivery.order.items[0].key, delivered[0].key);
});
