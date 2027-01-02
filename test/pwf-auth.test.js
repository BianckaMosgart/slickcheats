'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const pwfAuth = require('../lib/pwf-auth');

test('maps all 6 Temporary Spoofer variants strictly and fails closed on unknown', () => {
  assert.deepEqual(pwfAuth.mapVariantToPwfPlan('1 Day'), { type: 'days', duration: 1 });
  assert.deepEqual(pwfAuth.mapVariantToPwfPlan('3 Days'), { type: 'days', duration: 3 });
  assert.deepEqual(pwfAuth.mapVariantToPwfPlan('1 Week'), { type: 'days', duration: 7 });
  assert.deepEqual(pwfAuth.mapVariantToPwfPlan('1 Month'), { type: 'days', duration: 30 });
  assert.deepEqual(pwfAuth.mapVariantToPwfPlan('3 Months'), { type: 'days', duration: 90 });
  assert.deepEqual(pwfAuth.mapVariantToPwfPlan('Lifetime'), { type: 'lifetime', duration: 0 });
  assert.equal(pwfAuth.mapVariantToPwfPlan('Unknown Plan'), null);
  assert.equal(pwfAuth.mapVariantToPwfPlan(''), null);
});

test('matches Temporary Spoofer route and ignores Fortnite External / addons', () => {
  assert.equal(pwfAuth.isPwfItem({ route: '/store/spoofers/temporary-spoofer/' }), true);
  assert.equal(pwfAuth.isPwfItem({ route: '/store/spoofers/temporary-spoofer/', id: 'x::addon::1' }), false);
  assert.equal(pwfAuth.isPwfItem({ route: '/store/fortnite/fortnite-external/' }), false);
});

test('generateKeys sends exact Bearer header and duration payload', async () => {
  const prevKey = process.env.PWF_AUTH_API_KEY;
  process.env.PWF_AUTH_API_KEY = 'pwf_test_key_1234567890';
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, method: opts.method, headers: opts.headers, body: JSON.parse(opts.body) });
    return {
      ok: true,
      status: 201,
      async text() {
        return JSON.stringify({ success: true, count: 2, keys: ['KEY-AAAA-1111', 'KEY-BBBB-2222'], type: 'days', duration: 3, max_devices: 1 });
      },
    };
  };
  try {
    const res = await pwfAuth.generateKeys({ type: 'days', duration: 3, count: 2, note: 'order:ORD-TEST', fetchImpl: fakeFetch });
    assert.deepEqual(res.keys, ['KEY-AAAA-1111', 'KEY-BBBB-2222']);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://pwfauth.com/api/v1/keys');
    assert.equal(calls[0].headers.Authorization, 'Bearer pwf_test_key_1234567890');
    assert.deepEqual(calls[0].body, { count: 2, type: 'days', duration: 3, max_devices: 1, note: 'order:ORD-TEST' });

    const lifeCalls = [];
    const fakeLifeFetch = async (url, opts) => {
      lifeCalls.push(JSON.parse(opts.body));
      return {
        ok: true,
        status: 201,
        async text() {
          return JSON.stringify({ success: true, count: 1, keys: ['KEY-LIFE-9999'], type: 'lifetime', duration: 0, max_devices: 1 });
        },
      };
    };
    const lifeRes = await pwfAuth.generateKeys({ type: 'lifetime', duration: 0, count: 1, fetchImpl: fakeLifeFetch });
    assert.deepEqual(lifeRes.keys, ['KEY-LIFE-9999']);
    assert.deepEqual(lifeCalls[0], { count: 1, type: 'lifetime', max_devices: 1 });
  } finally {
    if (prevKey === undefined) delete process.env.PWF_AUTH_API_KEY;
    else process.env.PWF_AUTH_API_KEY = prevKey;
  }
});
