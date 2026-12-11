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
const { buildOrderCreatedEmail } = require('../lib/email-templates');
const { sendTransactionalEmail } = require('../lib/security');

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
  state = { ...quoted, payment_status: 'finished', actually_paid: '10.800000999999999999' };
  assert.equal((await provider.getPayment(order)).status, 'underpaid');
  state = { ...state, actually_paid: '10.800001', pay_amount: '10.800002' };
  assert.equal((await provider.getPayment(order)).status, 'underpaid');
  state = { ...state, pay_amount: quoted.pay_amount, actually_paid_currency: 'usdttrc20' };
  assert.equal((await provider.getPayment(order)).status, 'wrong_asset');
  state = { ...state, actually_paid_currency: quoted.pay_currency };
  assert.equal((await provider.getPayment(order)).status, 'finished');
  state = { ...state, pay_currency: 'usdttrc20' };
  await assert.rejects(provider.getPayment(order), /does not match/);
  assert.equal(provider.verifyIpn(quoted, sign(quoted)), true);
  assert.equal(provider.verifyIpn({ ...quoted, price_amount: 1 }, sign(quoted)), false);
  await assert.rejects(createNowPayments({ apiKey: key }).createPayment({ coin: 'USDT' }), /not configured/);
});

test('rejects below-minimum live orders before creating an invoice', async () => {
  const calls = [];
  const provider = createNowPayments({
    apiKey: key, ipnSecret: secret, siteUrl: site,
    fetchImpl: async (url, opts) => {
      calls.push(opts.method);
      assert.equal(url, 'https://api.nowpayments.io/v1/min-amount?currency_from=ltc&fiat_equivalent=eur&is_fixed_rate=true');
      return Response.json({ fiat_equivalent: 4.54801834 });
    },
  });
  await assert.rejects(provider.createPayment({ orderId, totalEur: 0.95, coin: 'LTC' }), {
    belowMinimum: true, minimumEur: 4.55,
  });
  assert.deepEqual(calls, ['GET']);
});

test('Resend receives the configured order-created template and invoice variables', async (t) => {
  const previous = { template: process.env.RESEND_TEMPLATE_ORDER_CREATED, key: process.env.RESEND_API_KEY };
  process.env.RESEND_TEMPLATE_ORDER_CREATED = 'order-received-test';
  process.env.RESEND_API_KEY = 'fixture-resend-key';
  t.after(() => {
    for (const [name, value] of Object.entries({
      RESEND_TEMPLATE_ORDER_CREATED: previous.template, RESEND_API_KEY: previous.key,
    })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  let payload;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    payload = JSON.parse(options.body);
    return Response.json({ id: 'fixture-email-id' });
  });
  const invoiceUrl = site + '/invoice/' + orderId + '?access=fixture';
  const message = buildOrderCreatedEmail({
    order: { orderId, invoiceNumber: 'TEST-1', email: 'buyer@example.test', paymentMethodLabel: 'Crypto (Litecoin)' },
    totalFormatted: '€10.00',
    invoiceUrl,
  });
  const entry = await sendTransactionalEmail(message);
  assert.equal(entry.sent, true);
  assert.deepEqual(payload.to, ['buyer@example.test']);
  assert.equal(payload.template.id, 'order-received-test');
  assert.deepEqual(payload.template.variables, {
    order_id: orderId, invoice_number: 'TEST-1', payment_method: 'Crypto (Litecoin)',
    total_formatted: '€10.00', invoice_url: invoiceUrl,
  });
  assert.ok(!payload.html && !payload.attachments && !JSON.stringify(entry).includes(invoiceUrl));
});

test('checkout emails the invoice and releases the stocked variant once for each verified provider', async (t) => {
  const csrf = 'a'.repeat(48);
  const sid = 'b'.repeat(48);
  const customer = { Cookie: 'core_csrf=' + csrf + '; hydro_sid=' + sid, 'X-CSRF-Token': csrf };
  const signedIn = { ...customer, Cookie: customer.Cookie + '; core_at=fixture-account-session' };
  const account = { id: 'dc30e930-7b6a-4a43-8409-3015c9b825c8', email: 'account@example.test' };
  let authStatus = 200;
  const items = [{ id: '/test/::day', title: 'Test Product', route: '/test/', variantLabel: '1 Day', qty: 1, lineTotalEur: 10, unitUsd: 10 }];
  const delivered = [{ ...items[0], key: 'FIXTURE-KEY-FOR-ONE-DAY-' + 'A'.repeat(60) }];
  let server;
  let order;
  let stock = false;
  let providerCreates = 0;
  let settlements = 0;
  let issueWrongVariant = false;
  let state = quoted;
  const stripeSecret = 'whsec_fixture';
  const stripeSdk = require('stripe')('sk_test_fixture');
  const stripeSession = {
    id: 'cs_test_fixture', mode: 'payment', payment_status: 'unpaid', currency: 'eur', amount_total: 1000,
    client_reference_id: orderId, url: 'https://checkout.stripe.com/fixture',
  };
  let stripeStatus = stripeSession;
  const events = new Set();
  const sentMail = [];
  const store = {
    loadCart: async () => items,
    updateCart: async () => {},
    resolveAuthoritativeItems: () => ({ ok: true, items }),
    checkLicenseStock: async () => stock,
    checkIssuedLicenses: async (entry, keys) => entry.orderId === orderId && keys[0]?.variantLabel === '1 Day',
    createPendingOrder: async (input) => {
      assert.equal(input.cryptoDiscountPct, input.paymentMethod === 'crypto' ? 5 : 0);
      const crypto = await input.getCryptoMeta?.({ orderId, totalEur: 10 });
      order = { ...input, orderId, totalEur: 10, crypto, status: 'pending', invoiceNumber: 'TEST-1',
        expiresAt: Date.now() + 60_000, createdAt: Date.now(), items };
      return { ok: true, order };
    },
    getOrder: async () => order,
    lockOrder: async () => order,
    canAccessOrder: (entry, viewer) => entry.sessionId === viewer.sessionId,
    recordCryptoCheck: async () => {},
    appendAuditLog: async () => {},
    isWebhookProcessed: async (id) => events.has(id),
    claimWebhookEvent: async (id) => events.add(id),
    reservePaymentTransaction: async (id, reference) => {
      assert.equal(id, orderId);
      assert.equal(reference, order.paymentMethod === 'stripe' ? stripeSession.id : 'nowpayments:' + quoted.payment_id);
      return true;
    },
    markOrderPaid: async (id, metadata) => {
      assert.deepEqual(metadata.issuedItems, delivered);
      if (order.paymentMethod === 'stripe') assert.equal(metadata.verifiedStripe, true);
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
    stripe: function StripeFixture() {
      return {
        webhooks: stripeSdk.webhooks,
        checkout: { sessions: {
          create: async (params) => {
            assert.equal(params.mode, 'payment');
            assert.equal(params.client_reference_id, orderId);
            assert.equal(params.line_items[0].price_data.unit_amount, 1000);
            assert.equal(params.customer_email, order.email);
            return stripeSession;
          },
          retrieve: async () => stripeStatus,
        } },
      };
    },
    './lib/security': { ...localRequire('./lib/security'), sendTransactionalEmail: async (message) => {
      sentMail.push(message);
      return { sent: true };
    } },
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
    process: { env: {
      PORT: '0', SITE_URL: site, NOWPAYMENTS_API_KEY: key, NOWPAYMENTS_IPN_SECRET: secret, NOWPAYMENTS_SANDBOX: 'true',
      STRIPE_SECRET_KEY: 'sk_test_fixture', STRIPE_WEBHOOK_SECRET: stripeSecret,
      SUPABASE_URL: 'https://auth.example.test', SUPABASE_PUBLISHABLE_KEY: 'fixture-public',
    } },
    fetch: async (url, request) => {
      const { origin, pathname } = new URL(url);
      assert.equal(origin, 'https://auth.example.test');
      assert.equal(request.headers.Authorization, 'Bearer fixture-account-session');
      if (pathname === '/auth/v1/user') {
        return Response.json(authStatus === 200 ? account : {}, { status: authStatus });
      }
      assert.match(pathname, /^\/rest\/v1\/(profiles|orders|user_products)$/);
      return Response.json([]);
    },
    console: { log() {}, warn() {}, error() {} },
    setInterval, setTimeout, clearTimeout, URL, Buffer,
  }, { filename: entry });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  if (!server.listening) await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const chrome = process.env.CHECKOUT_TEST_CHROME;
  let page;
  if (chrome) {
    const browser = await require('puppeteer-core').launch({ executablePath: chrome, headless: true });
    t.after(() => browser.close());
    const context = browser.defaultBrowserContext();
    await context.setCookie({ name: 'hydro_sid', value: sid, url: origin });
    page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      if (request.url().startsWith(origin + '/')) request.continue();
      else request.abort();
    });
  }
  async function checkLayout(route, selectors) {
    if (!page) return;
    for (const width of [320, 375, 390, 430, 1024]) {
      await page.setViewport({ width, height: 800, isMobile: width < 500, hasTouch: width < 500 });
      await page.goto(origin + route);
      const sizing = await page.evaluate((targets) => {
        const viewport = document.documentElement.clientWidth;
        const bounds = targets.map((selector) => {
          const element = document.querySelector(selector);
          if (!element) return { selector, missing: true };
          const rect = element.getBoundingClientRect();
          return {
            selector, left: rect.left, right: rect.right, height: rect.height,
            overflow: element.scrollWidth > element.clientWidth + 1,
          };
        });
        const pageWidth = document.documentElement.scrollWidth;
        const overflow = pageWidth > viewport + 1
          ? Array.from(document.querySelectorAll('body *')).flatMap((element) => {
              const {right} = element.getBoundingClientRect();
              return right > viewport + 1 ? [element.getAttribute('class') || element.tagName] : [];
            }).slice(0, 25)
          : [];
        return { viewport, pageWidth, bounds, overflow };
      }, selectors);
      assert.ok(sizing.viewport === width && sizing.pageWidth <= width + 1, JSON.stringify({ width, route, sizing }));
      for (const box of sizing.bounds) {
        assert.ok(!box.missing && box.left >= -1 && box.right <= width + 1 && !box.overflow, JSON.stringify({ width, route, box }));
        if (width < 500 && /copy/.test(box.selector)) assert.ok(box.height >= 44, JSON.stringify(box));
      }
    }
  }
  const checkout = () => fetch(origin + '/api/crypto/create-invoice', {
    method: 'POST', headers: customer, body: JSON.stringify({ email: 'buyer@example.test', coin: 'USDT' }),
  });
  const ipn = (payload, signature = sign(payload)) => fetch(origin + '/api/webhooks/nowpayments', {
    method: 'POST', headers: { 'x-nowpayments-sig': signature }, body: JSON.stringify(payload),
  });
  assert.equal((await checkout()).status, 409);
  assert.equal(providerCreates, 0);
  assert.equal(sentMail.length, 0);
  stock = true;
  const creation = await checkout();
  assert.equal(creation.status, 200);
  const { invoice } = await creation.json();
  assert.equal(invoice.invoiceUrl, '/invoice/' + orderId);
  assert.equal(invoice.address, address);
  assert.equal(sentMail.length, 1);
  assert.match(sentMail[0].subject, /^Order received/);
  assert.ok(!sentMail[0].html.includes(delivered[0].key));
  const mailLink = new URL(sentMail[0].html.match(/href="([^"]+)">Open invoice/)[1]);
  assert.equal(mailLink.origin, site);
  assert.equal(mailLink.pathname, invoice.invoiceUrl);
  const emailInvoice = await fetch(origin + mailLink.pathname + mailLink.search);
  assert.equal(emailInvoice.status, 200);
  assert.equal(emailInvoice.headers.get('referrer-policy'), 'no-referrer');
  const guestInvoiceHtml = await emailInvoice.text();
  assert.ok(guestInvoiceHtml.includes('/api/orders/' + orderId + mailLink.search));
  assert.ok(guestInvoiceHtml.includes(address) && !guestInvoiceHtml.includes(delivered[0].key));
  const guestPdf = await fetch(origin + '/api/orders/' + orderId + '/invoice.pdf' + mailLink.search);
  assert.equal(guestPdf.headers.get('content-type'), 'application/pdf');
  const pendingHtml = await (await fetch(origin + invoice.invoiceUrl, { headers: customer })).text();
  assert.ok(pendingHtml.includes(address) && pendingHtml.includes('10.800001'));
  assert.ok(!pendingHtml.includes(delivered[0].key));
  await checkLayout('/store/cart/', ['.cs-co-grid', '.cs-pay-grid', '.cs-coin-row']);
  await checkLayout(invoice.invoiceUrl, ['.cs-invoice-qr', '.cs-crypto-addr-box code', '.cs-mini-copy']);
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
  const guestStatus = await (await fetch(origin + '/api/orders/' + orderId + mailLink.search)).json();
  assert.deepEqual(guestStatus, { ok: true, orderStatus: 'paid', status: 'confirmed' });

  const card = await fetch(origin + '/api/stripe/create-checkout', {
    method: 'POST', headers: customer, body: JSON.stringify({ email: 'buyer@example.test' }),
  });
  assert.equal(card.status, 200);
  assert.equal((await card.json()).url, stripeSession.url);
  assert.equal(sentMail.filter(({ subject }) => subject.startsWith('Order received')).length, 2);
  await checkLayout(invoice.invoiceUrl, ['.cs-invoice-message', '.cs-invoice-message .cs-cta']);
  const stripeIpn = (id, session, invalidSignature = false) => {
    const body = JSON.stringify({ id, type: 'checkout.session.completed', data: { object: session } });
    const signature = stripeSdk.webhooks.generateTestHeaderString({ payload: body, secret: stripeSecret });
    return fetch(origin + '/api/webhooks/stripe', {
      method: 'POST', headers: { 'Stripe-Signature': invalidSignature ? 'invalid' : signature }, body,
    });
  };
  assert.equal((await stripeIpn('evt_unpaid', stripeStatus)).status, 200);
  stripeStatus = { ...stripeSession, payment_status: 'paid', amount_total: 999 };
  assert.equal((await stripeIpn('evt_wrong_amount', stripeStatus)).status, 400);
  stripeStatus = { ...stripeStatus, amount_total: 1000 };
  assert.equal((await stripeIpn('evt_paid', stripeStatus, true)).status, 400);
  assert.equal(settlements, 2);
  order.status = 'expired'; // An older local invoice expired before the Stripe payment completed.
  assert.equal((await stripeIpn('evt_paid', stripeStatus)).status, 200);
  assert.equal((await stripeIpn('evt_paid', stripeStatus)).status, 200);
  assert.equal(settlements, 3);
  const paidCard = await (await fetch(origin + invoice.invoiceUrl, { headers: customer })).text();
  assert.ok(paidCard.includes(delivered[0].key));
  await checkLayout(invoice.invoiceUrl, ['.cs-key-box code', '.cs-copy-btn', '.cs-success-actions']);

  const guestCart = await (await fetch(origin + '/store/cart/', { headers: customer })).text();
  assert.match(guestCart, /id="cs-email"[^>]+autocomplete="email"/);
  assert.doesNotMatch(guestCart, /id="cs-email"[^>]+readonly/);
  const accountCart = await (await fetch(origin + '/store/cart/', { headers: signedIn })).text();
  assert.match(accountCart, /id="cs-email"[^>]+value="account@example.test" readonly/);

  for (const endpoint of ['/api/crypto/create-invoice', '/api/stripe/create-checkout']) {
    const checkoutWithEmail = (headers, body) => fetch(origin + endpoint, {
      method: 'POST', headers, body: JSON.stringify(body),
    });
    const guest = await checkoutWithEmail(customer, { email: 'guest@example.test', coin: 'USDT' });
    assert.equal(guest.status, 200);
    assert.equal(order.email, 'guest@example.test');
    assert.equal(order.userId, null);
    assert.equal(sentMail.at(-1).to, 'guest@example.test');

    for (const body of [{ coin: 'USDT' }, { coin: 'USDT', email: 'other@example.test' }]) {
      const authenticated = await checkoutWithEmail(signedIn, body);
      assert.equal(authenticated.status, 200);
      assert.equal(order.email, account.email);
      assert.equal(order.userId, account.id);
      assert.equal(sentMail.at(-1).to, account.email);
    }

    authStatus = 503;
    const before = order;
    const unavailable = await checkoutWithEmail(signedIn, { email: 'other@example.test', coin: 'USDT' });
    assert.ok(unavailable.status >= 500);
    assert.equal(order, before);
    authStatus = 200;
  }
});
