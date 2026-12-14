import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { fetchAllPcoPages, fetchWithRateLimitRetry, mapWithConcurrency } from '../lib/pcoClient.js';
import { requireAuth, requireAdmin } from '../lib/authMiddleware.js';
import { defaultColumnForStep } from '../lib/columnMapping.js';
import { verifyPcoSignature } from '../lib/verifyPcoSignature.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    clearedCookies: [],
    redirectUrl: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    clearCookie(name, options) {
      this.clearedCookies.push({ name, options });
      return this;
    },
    redirect(url) {
      this.redirectUrl = url;
      return this;
    },
  };
  return res;
}

test('defaultColumnForStep maps workflow steps accurately', () => {
  assert.equal(defaultColumnForStep({ name: 'First Contact', position: 0 }), 'new');
  assert.equal(defaultColumnForStep({ name: 'Follow-up Call', position: 1 }), 'waiting');
  assert.equal(defaultColumnForStep({ name: 'Mark Complete', position: 2 }), 'completed');
  assert.equal(defaultColumnForStep({ name: 'Assign Pastor', position: 1 }), 'action_required');
});

test('fetchAllPcoPages follows links.next and aggregates data + included', async () => {
  const originalFetch = global.fetch;
  let calls = 0;

  global.fetch = async (url) => {
    calls++;
    if (url === 'https://api.example.test/cards?per_page=100') {
      return new Response(
        JSON.stringify({
          data: [{ id: '1' }, { id: '2' }],
          included: [{ id: 'p1', type: 'Person' }],
          links: { next: 'https://api.example.test/cards?offset=2' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        data: [{ id: '3' }],
        included: [{ id: 'p2', type: 'Person' }],
        links: {},
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const result = await fetchAllPcoPages('https://api.example.test/cards?per_page=100', 'Bearer test');
    assert.equal(result.ok, true);
    assert.equal(calls, 2);
    assert.deepEqual(result.data.map((d) => d.id), ['1', '2', '3']);
    assert.deepEqual(result.included.map((i) => i.id), ['p1', 'p2']);
  } finally {
    global.fetch = originalFetch;
  }
});

test('fetchAllPcoPages surfaces HTTP 403 error cleanly', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => new Response('Forbidden', { status: 403 });

  try {
    const result = await fetchAllPcoPages('https://api.example.test/cards', 'Bearer test');
    assert.equal(result.ok, false);
    assert.equal(result.status, 403);
  } finally {
    global.fetch = originalFetch;
  }
});

test('fetchWithRateLimitRetry retries on 429 and succeeds', async () => {
  const originalFetch = global.fetch;
  let attempts = 0;

  global.fetch = async () => {
    attempts++;
    if (attempts === 1) {
      return new Response('Too Many Requests', {
        status: 429,
        headers: { 'retry-after': '0.01' },
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  try {
    const res = await fetchWithRateLimitRetry('https://api.example.test/field_data');
    assert.equal(res.status, 200);
    assert.equal(attempts, 2);
  } finally {
    global.fetch = originalFetch;
  }
});

test('mapWithConcurrency enforces concurrency limit and preserves order', async () => {
  const items = [1, 2, 3, 4, 5, 6, 7, 8];
  let active = 0;
  let maxActive = 0;

  const results = await mapWithConcurrency(items, 3, async (item) => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 10));
    active--;
    return item * 10;
  });

  assert.ok(maxActive <= 3, `Expected max concurrency <= 3, got ${maxActive}`);
  assert.deepEqual(results, [10, 20, 30, 40, 50, 60, 70, 80]);
});

test('requireAuth and requireAdmin validate JWT cookies and admin flag', () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'unit-test-secret';

  try {
    // Missing cookie -> 401
    const resMissing = createMockRes();
    let nextCalled = false;
    requireAuth({ cookies: {} }, resMissing, () => { nextCalled = true; });
    assert.equal(resMissing.statusCode, 401);
    assert.equal(nextCalled, false);

    // Valid non-admin token -> passes requireAuth, blocked by requireAdmin (403)
    const userToken = jwt.sign({ id: '42', isAppAdmin: false }, process.env.JWT_SECRET);
    const reqUser = { cookies: { pco_auth: userToken } };
    const resUserAuth = createMockRes();
    nextCalled = false;
    requireAuth(reqUser, resUserAuth, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(reqUser.user.id, '42');

    const resUserAdmin = createMockRes();
    nextCalled = false;
    requireAdmin({ cookies: { pco_auth: userToken } }, resUserAdmin, () => { nextCalled = true; });
    assert.equal(resUserAdmin.statusCode, 403);
    assert.equal(nextCalled, false);

    // Valid admin token -> passes requireAdmin
    const adminToken = jwt.sign({ id: '1', isAppAdmin: true }, process.env.JWT_SECRET);
    const resAdmin = createMockRes();
    nextCalled = false;
    requireAdmin({ cookies: { pco_auth: adminToken } }, resAdmin, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('verifyPcoSignature validates HMAC-SHA256 against comma-separated secrets', () => {
  const prevSecrets = process.env.PCO_WEBHOOK_SECRETS;
  process.env.PCO_WEBHOOK_SECRETS = 'secret-one, secret-two';

  try {
    const rawBody = Buffer.from(JSON.stringify({ data: [{ id: 'evt_1' }] }), 'utf8');
    const validSig = crypto.createHmac('sha256', 'secret-two').update(rawBody).digest('hex');

    // Invalid signature -> 401
    const resBad = createMockRes();
    let nextCalled = false;
    verifyPcoSignature(
      { headers: { 'x-pco-webhooks-authenticity': 'deadbeef' }, body: rawBody },
      resBad,
      () => { nextCalled = true; }
    );
    assert.equal(resBad.statusCode, 401);
    assert.equal(nextCalled, false);

    // Valid signature -> parses JSON and calls next
    const reqGood = { headers: { 'x-pco-webhooks-authenticity': validSig }, body: rawBody };
    const resGood = createMockRes();
    nextCalled = false;
    verifyPcoSignature(reqGood, resGood, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.deepEqual(reqGood.body, { data: [{ id: 'evt_1' }] });
  } finally {
    if (prevSecrets === undefined) delete process.env.PCO_WEBHOOK_SECRETS;
    else process.env.PCO_WEBHOOK_SECRETS = prevSecrets;
  }
});
