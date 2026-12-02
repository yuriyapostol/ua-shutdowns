// Explicit integration suite: npm run test:store-sync (requires Chrome or Playwright Chromium).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { buildPlan, ListingPage, validateAdapter, synchronize, discoverGoogleAdapter, previewListing, requireLanguages } from '../scripts/store-sync.mjs';

const config = {
  localeMode: 'native', localeControl: '#locale', localeSelected: '#locale', localeSelectedAttribute: 'value',
  locales: { en: 'en', uk: 'uk' }, ready: 'main[data-locale="{locale}"]', description: '#description',
  screenshots: '#screenshots', screenshotImages: '#gallery img', removeScreenshot: '#gallery button',
  upload: '#upload', save: '#save', saved: '#saved:not([hidden])'
};
// Native select.value is a property, so expose its selected option through a stable attribute for the fixture.
config.localeSelected = '#locale option:checked';

async function fixture(t, file = 'store-listing.html') {
  let executablePath = process.env.STORE_SYNC_TEST_BROWSER;
  if (!executablePath) {
    try { await access('/usr/bin/google-chrome'); executablePath = '/usr/bin/google-chrome'; } catch {}
  }
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const html = await readFile(new URL('./fixtures/' + file, import.meta.url), 'utf8');
  await page.route('http://store-sync.test/**', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('http://store-sync.test/');
  return page;
}

test('real browser saves two locales, preserves exact screenshot order on reload, and is idempotent', async t => {
  const page = await fixture(t);
  const plan = await buildPlan({ languages: ['uk', 'en'] });
  const adapter = new ListingPage(page, validateAdapter(config, plan, false), 5000);
  const directory = await mkdtemp(join(tmpdir(), 'store-sync-browser-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  // Seed an existing gallery to exercise backup and replacement, not just first upload.
  const oldImage = 'data:image/png;base64,' + (await readFile(plan[0].images[4].path)).toString('base64');
  await page.evaluate(src => localStorage.setItem('uk', JSON.stringify({ description: 'Old text', images: [src] })), oldImage);
  const report = { runId: 'test', locales: plan.map(item => ({ locale: item.locale, status: 'pending' })) };
  await synchronize(adapter, plan, report, join(directory, 'report.json'), false);
  assert.ok(report.locales.every(row => row.status === 'verified'));
  assert.equal(await readFile(join(directory, 'backups/test/uk/description.txt'), 'utf8'), 'Old text');
  assert.deepEqual(await readFile(join(directory, 'backups/test/uk/screenshot-1.image')), await readFile(plan[0].images[4].path));
  for (const item of plan) {
    await adapter.select(item.locale);
    assert.equal(await adapter.matches(item, false), true);
  }
  // Re-running a verified draft must not touch it, even if save controls disappear.
  await page.locator('#save').evaluate(el => el.remove());
  await synchronize(adapter, [plan[1]], { runId: 'again', locales: [{ locale: 'en', status: 'pending' }] }, join(directory, 'again.json'), false);
});

test('a false save acknowledgement fails persisted-data verification', async t => {
  const page = await fixture(t);
  const [item] = await buildPlan({ languages: ['en'] });
  const adapter = new ListingPage(page, config, 5000);
  await adapter.select('en');
  await page.evaluate(() => localStorage.setItem('loseImages', 'true'));
  await assert.rejects(adapter.update(item, false), /Saved draft differs/);
});

test('text-only mode keeps existing screenshots intact', async t => {
  const page = await fixture(t);
  const [item] = await buildPlan({ languages: ['uk'], 'text-only': true });
  const src = 'data:image/png;base64,' + (await readFile(new URL('../store/uk/screenshots/01-schedule.png', import.meta.url))).toString('base64');
  await page.evaluate(src => localStorage.setItem('uk', JSON.stringify({ description: 'Old', images: [src] })), src);
  const adapter = new ListingPage(page, config, 5000);
  await adapter.select('uk');
  await adapter.update(item, true);
  assert.equal(await page.locator('#gallery img').getAttribute('src'), src);
});

test('custom locale dropdown waits for the loaded locale form', async t => {
  const page = await fixture(t);
  const [item] = await buildPlan({ languages: ['uk'], 'text-only': true });
  const custom = { ...config, localeMode: 'custom', localeControl: '#customLocale',
    localeSelected: '#selectedLocale', localeSelectedAttribute: undefined,
    localeOption: '[role=option][data-code="{locale}"]' };
  const adapter = new ListingPage(page, validateAdapter(custom, [item], true), 5000);
  await adapter.select('uk');
  await adapter.update(item, true);
  assert.equal(await adapter.matches(item, true), true);
  assert.equal(await page.locator('main').getAttribute('data-locale'), 'uk');
});

test('image verification accepts lossless re-encoding and rejects reordered images', async t => {
  const page = await fixture(t);
  const [item] = await buildPlan({ languages: ['en'] });
  const sources = await Promise.all(item.images.map(async image => 'data:image/png;base64,' + (await readFile(image.path)).toString('base64')));
  await page.evaluate(async sources => {
    const image = new Image(); image.src = sources[0]; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0); sources[0] = canvas.toDataURL('image/png');
    localStorage.setItem('en', JSON.stringify({ description: '', images: sources }));
  }, sources);
  const adapter = new ListingPage(page, config, 5000);
  await page.reload(); await adapter.select('en');
  assert.notEqual(await page.locator('#gallery img').first().getAttribute('src'), sources[0]);
  assert.equal(await adapter.imagesMatch(item), true);
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('en')); data.images.reverse();
    localStorage.setItem('en', JSON.stringify(data));
  });
  await page.reload(); await adapter.select('en');
  assert.equal(await adapter.imagesMatch(item), false);
});

test('Google auto-detection previews without writes and saves drafts without touching shared images or submission', async t => {
  const page = await fixture(t, 'google-store-listing.html');
  const plan = await buildPlan({ languages: ['uk', 'en'] });
  const config = await discoverGoogleAdapter(page);
  const adapter = new ListingPage(page, validateAdapter(config, plan, false), 5000);
  assert.deepEqual(adapter.availableLanguages(), ['en', 'uk']);
  assert.throws(() => requireLanguages(adapter, [...plan, { locale: 'cs' }]), /Upload the new ZIP/);
  await adapter.select('uk');
  const directory = await mkdtemp(join(tmpdir(), 'store-sync-google-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const before = await page.evaluate(() => JSON.stringify(localStorage));
  const report = await previewListing(adapter, [...plan, { locale: 'cs' }], 'id', join(directory, 'preview.json'), false);
  assert.equal(report.locales[2].status, 'needs-package-upload');
  assert.equal(await adapter.currentLocale(), 'uk');
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), before);
  assert.deepEqual(await page.evaluate(() => [window.saves, window.submissions]), [0, 0]);
  await adapter.update(plan[0], false);
  assert.equal(await adapter.matches(plan[0], false), true);
  assert.equal(await page.locator('[data-is-global=true] [data-image-key]').getAttribute('data-image-key'), 'global');
  assert.equal(await page.evaluate(() => window.submissions), 0);
});
