import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PUBLIC_CONTENT,
  mergePublicContent,
  resolveCmsMedia,
} from '../src/lib/publicLandingDefaults.js';
import publicContentHandler, {
  isValidImageSrc,
  isValidMediaSlotKey,
} from '../api/public-content.js';
import { COOKIE_NAME, signAuthSession } from '../api/_authToken.js';

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  return {
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
    end(raw) {
      body = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return this;
    },
    get result() {
      return { statusCode, headers, body };
    },
  };
}

test('mergePublicContent returns full defaults for null/malformed input and safely merges overrides', () => {
  const fromNull = mergePublicContent(null);
  assert.equal(fromNull.hero.title, DEFAULT_PUBLIC_CONTENT.hero.title);
  assert.equal(fromNull.pillarsSection.items.length, 3);

  const fromBroken = mergePublicContent('{broken json');
  assert.equal(fromBroken.footer.brandTitle, DEFAULT_PUBLIC_CONTENT.footer.brandTitle);

  const merged = mergePublicContent({
    hero: { title: 'CLB NITEK 2027' },
    pillarsSection: {
      headingMain: 'Khám phá công nghệ',
      items: [{ id: 'p-1', title: 'AIoT', description: 'Mới', tags: ['Edge AI'] }],
    },
  });
  assert.equal(merged.hero.title, 'CLB NITEK 2027');
  assert.equal(merged.hero.slogan, DEFAULT_PUBLIC_CONTENT.hero.slogan);
  assert.equal(merged.pillarsSection.headingMain, 'Khám phá công nghệ');
  assert.equal(merged.pillarsSection.headingAccent, DEFAULT_PUBLIC_CONTENT.pillarsSection.headingAccent);
  assert.equal(merged.pillarsSection.items.length, 1);
  assert.equal(merged.pillarsSection.items[0].title, 'AIoT');
});

test('resolveCmsMedia prioritizes mediaMap over customSrc over fallbackAssetMap', () => {
  const fallback = { cms_media_footer_logo: '/assets/default-logo.jpg' };
  assert.equal(
    resolveCmsMedia('cms_media_footer_logo', {}, fallback, ''),
    '/assets/default-logo.jpg'
  );
  assert.equal(
    resolveCmsMedia('cms_media_footer_logo', {}, fallback, 'https://cdn.example/custom.png'),
    'https://cdn.example/custom.png'
  );
  assert.equal(
    resolveCmsMedia(
      'cms_media_footer_logo',
      { cms_media_footer_logo: 'data:image/webp;base64,AAA' },
      fallback,
      'https://cdn.example/custom.png'
    ),
    'data:image/webp;base64,AAA'
  );
});

test('isValidMediaSlotKey and isValidImageSrc enforce strict allowlists', () => {
  assert.equal(isValidMediaSlotKey('cms_media_project_workshop-stem'), true);
  assert.equal(isValidMediaSlotKey('cms_media_footer_logo'), true);
  assert.equal(isValidMediaSlotKey('app_users'), false);
  assert.equal(isValidMediaSlotKey('cms_media_../secret'), false);
  assert.equal(isValidMediaSlotKey(`cms_media_${'a'.repeat(80)}`), false);

  assert.equal(isValidImageSrc('https://example.com/photo.jpg'), true);
  assert.equal(isValidImageSrc('data:image/webp;base64,AAAA'), true);
  assert.equal(isValidImageSrc('javascript:alert(1)'), false);
  assert.equal(isValidImageSrc(''), false);
});

test('public-content API blocks unauthenticated and reception-role POST requests', async () => {
  const resUnauth = createMockRes();
  await publicContentHandler(
    { method: 'POST', headers: {}, body: { action: 'save_content', content: {} } },
    resUnauth
  );
  assert.equal(resUnauth.result.statusCode, 401);

  const { token: receptionToken } = signAuthSession({
    id: 'u-rec-test',
    username: 'reception',
    role: 'reception',
  });
  const resReception = createMockRes();
  await publicContentHandler(
    {
      method: 'POST',
      headers: { cookie: `${COOKIE_NAME}=${encodeURIComponent(receptionToken)}` },
      body: { action: 'save_content', content: {} },
    },
    resReception
  );
  assert.equal(resReception.result.statusCode, 401);
});
