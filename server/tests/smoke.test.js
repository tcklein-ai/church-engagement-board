import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

// Provide safe in-memory env vars before importing server.js (dotenv will not override these)
process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'smoke-test-service-role-key';
process.env.JWT_SECRET = 'smoke-test-jwt-secret';
process.env.PCO_WEBHOOK_SECRETS = 'smoke-test-webhook-secret';
process.env.FRONTEND_ORIGIN = 'http://localhost:5173';

const { app } = await import('../server.js');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Smoke: GET /health returns 200 { ok: true }', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, { ok: true });
});

test('Smoke: SPA routes serve compiled dist/index.html', async () => {
  for (const route of ['/', '/board/default/admin', '/attendance']) {
    const res = await fetch(`${baseUrl}${route}`);
    assert.equal(res.status, 200, `Expected 200 for ${route}`);
    const html = await res.text();
    assert.ok(html.includes('<div id="root">'), `Expected React root mount in ${route}`);
  }
});

test('Smoke: GET /auth/me returns 401 when unauthenticated and 200 with valid cookie', async () => {
  const unauthRes = await fetch(`${baseUrl}/auth/me`);
  assert.equal(unauthRes.status, 401);

  const token = jwt.sign(
    { id: '101', name: 'Test Staff', email: 'staff@example.org', isAppAdmin: false, pcoPermission: 'Editor' },
    process.env.JWT_SECRET
  );
  const authRes = await fetch(`${baseUrl}/auth/me`, {
    headers: { Cookie: `pco_auth=${token}` },
  });
  assert.equal(authRes.status, 200);
  const user = await authRes.json();
  assert.equal(user.name, 'Test Staff');
  assert.equal(user.pcoPermission, 'Editor');
});

test('Smoke: GET /auth/logout clears pco_auth with Secure/HttpOnly/SameSite=None and redirects', async () => {
  const res = await fetch(`${baseUrl}/auth/logout`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'http://localhost:5173');

  const setCookie = res.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('pco_auth=;'), 'Expected pco_auth to be cleared');
  assert.ok(/HttpOnly/i.test(setCookie), 'Expected HttpOnly flag');
  assert.ok(/Secure/i.test(setCookie), 'Expected Secure flag');
  assert.ok(/SameSite=None/i.test(setCookie), 'Expected SameSite=None flag');
});

test('Smoke: Protected API routes enforce authentication and admin/read-only guards', async () => {
  // Unauthenticated checks
  assert.equal((await fetch(`${baseUrl}/api/sync`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/attendance`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/config`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/cards/123/move`, { method: 'POST' })).status, 401);

  // Authenticated non-admin checks
  const userToken = jwt.sign(
    { id: '102', name: 'Volunteer', isAppAdmin: false, pcoPermission: 'Editor' },
    process.env.JWT_SECRET
  );
  const headers = { Cookie: `pco_auth=${userToken}`, 'Content-Type': 'application/json' };

  assert.equal((await fetch(`${baseUrl}/api/config`, { headers })).status, 403);

  const moveRes = await fetch(`${baseUrl}/api/cards/123/move`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ targetStepPcoId: '1', targetBoardColumn: 'waiting' }),
  });
  assert.equal(moveRes.status, 403);
});

test('Smoke: POST /webhooks/pco rejects missing and invalid signatures with 401', async () => {
  const missingSigRes = await fetch(`${baseUrl}/webhooks/pco`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: [] }),
  });
  assert.equal(missingSigRes.status, 401);

  const badSigRes = await fetch(`${baseUrl}/webhooks/pco`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-pco-webhooks-authenticity': 'invalid-signature',
    },
    body: JSON.stringify({ data: [] }),
  });
  assert.equal(badSigRes.status, 401);
});
