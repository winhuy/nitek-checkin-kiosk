import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COOKIE_NAME,
  signAuthSession,
  verifyAuthToken,
  verifyAuthSessionFromReq,
} from '../api/_authToken.js';

const TEST_SECRET = 'nitek-unit-test-hmac-secret-2026';

test('signAuthSession + verifyAuthToken validates admin and reception tokens', () => {
  for (const role of ['admin', 'reception']) {
    const { token, expiresAt } = signAuthSession(
      { id: `u-${role}-1`, username: role, role },
      TEST_SECRET
    );
    assert.ok(token.includes('.'));
    assert.ok(Date.parse(expiresAt) > Date.now());

    const verified = verifyAuthToken(token, TEST_SECRET);
    assert.equal(verified.ok, true);
    assert.equal(verified.session.id, `u-${role}-1`);
    assert.equal(verified.session.username, role);
    assert.equal(verified.session.role, role);
  }
});

test('verifyAuthToken rejects forged role escalation (reception -> admin)', () => {
  const { token } = signAuthSession(
    { id: 'u-rec-1', username: 'reception', role: 'reception' },
    TEST_SECRET
  );
  const [payloadB64, sigHex] = token.split('.');
  const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  decoded.role = 'admin';
  const tamperedPayload = Buffer.from(JSON.stringify(decoded), 'utf8').toString('base64url');
  const forgedToken = `${tamperedPayload}.${sigHex}`;

  assert.equal(verifyAuthToken(forgedToken, TEST_SECRET).ok, false);
});

test('verifyAuthToken rejects tampered signature, wrong secret, expired, and malformed tokens', () => {
  const { token } = signAuthSession(
    { id: 'u-adm-1', username: 'admin', role: 'admin' },
    TEST_SECRET
  );
  const [payloadB64, sigHex] = token.split('.');
  const flippedChar = sigHex[0] === 'a' ? 'b' : 'a';
  const tamperedSig = `${flippedChar}${sigHex.slice(1)}`;

  assert.equal(verifyAuthToken(`${payloadB64}.${tamperedSig}`, TEST_SECRET).ok, false);
  assert.equal(verifyAuthToken(token, 'different-secret').ok, false);

  const expired = signAuthSession(
    { id: 'u-adm-1', username: 'admin', role: 'admin', ttlMs: -1000 },
    TEST_SECRET
  );
  assert.equal(verifyAuthToken(expired.token, TEST_SECRET).ok, false);

  assert.equal(verifyAuthToken('', TEST_SECRET).ok, false);
  assert.equal(verifyAuthToken('not.a.valid.token', TEST_SECRET).ok, false);
  assert.equal(verifyAuthToken(null, TEST_SECRET).ok, false);
});

test('verifyAuthSessionFromReq extracts and verifies HttpOnly cookie from request headers', () => {
  const { token } = signAuthSession(
    { id: 'u-adm-9', username: 'admin', role: 'admin' },
    TEST_SECRET
  );

  const req = {
    headers: {
      cookie: `theme=light; ${COOKIE_NAME}=${encodeURIComponent(token)}; other=1`,
    },
  };
  const verified = verifyAuthSessionFromReq(req, TEST_SECRET);
  assert.equal(verified.ok, true);
  assert.equal(verified.session.id, 'u-adm-9');
  assert.equal(verified.session.role, 'admin');

  const missingCookieReq = { headers: { cookie: 'theme=light' } };
  assert.equal(verifyAuthSessionFromReq(missingCookieReq, TEST_SECRET).ok, false);
});
