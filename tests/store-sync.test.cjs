const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm, mkdir } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const script = import('../scripts/store-sync.mjs');

test('store sync defaults to local validation and rejects unsafe or ambiguous modes', async () => {
  const { options } = await script;
  assert.equal(options([]).apply, undefined);
  assert.equal(options(['--apply']).apply, true);
  assert.equal(options(['--preview']).preview, true);
  assert.equal(options(['--inspect']).inspect, true);
  assert.deepEqual(options(['--languages', 'uk,en,uk']).languages, ['uk', 'en']);
  for (const args of [
    ['--languages', '../uk'], ['--languages', ''], ['--timeout', '0'],
    ['--browser-url', 'http://example.com'], ['--browser-url', 'https://localhost:9222'],
    ['--browser-url', 'http://user:password@localhost:9222'],
    ['--extension-id', 'invalid'], ['--retry-failed'],
    ['--apply', '--preview'], ['--inspect', '--preview'],
    ['--apply', '--inspect', '--extension-id', 'a'.repeat(32)]
  ]) assert.throws(() => options(args), args.join(' '));
});

test('dashboard selection auto-detects IDs and rejects ambiguous or unrelated tabs', async () => {
  const { chooseDashboard } = await script;
  const make = url => ({ url: () => url });
  const id = 'a'.repeat(32), otherId = 'b'.repeat(32);
  const listing = make(`https://chrome.google.com/webstore/devconsole/publisher/${id}/edit`);
  const other = make(`https://chrome.google.com/webstore/devconsole/publisher/${otherId}/edit/listing`);
  assert.equal(chooseDashboard([listing]).extensionId, id);
  assert.equal(chooseDashboard([listing, other], id).page, listing);
  assert.throws(() => chooseDashboard([listing, other]));
  for (const page of [make('about:blank'), make(`https://evil.example/webstore/devconsole/pub/${id}/edit`),
    make(`https://chrome.google.com/webstore/devconsole/pub/${id}/edit/package`)]) {
    assert.throws(() => chooseDashboard([page]));
  }
});

test('missing package locales stop apply before edits; preview restores the original view', async () => {
  const { requireLanguages, previewListing } = await script;
  const directory = await mkdtemp(join(tmpdir(), 'store-sync-preview-'));
  try {
    const calls = [];
    const adapter = { availableLanguages: () => ['uk'], currentLocale: async () => 'uk',
      select: async locale => calls.push(locale), description: async () => 'Saved', imagesMatch: async () => true };
    const plan = [{ locale: 'cs', description: 'Local' }, { locale: 'uk', description: 'Local' }];
    assert.throws(() => requireLanguages(adapter, plan), /Upload the new ZIP/);
    assert.deepEqual(calls, []);
    const preview = await previewListing(adapter, plan, 'id', join(directory, 'preview.json'), false);
    assert.equal(preview.status, 'complete');
    assert.deepEqual(preview.locales.map(row => row.status), ['needs-package-upload', 'would-update']);
    assert.deepEqual(calls, ['uk', 'uk']);
    assert.equal(preview.locales[1].screenshotsMatch, true);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('a failed preview restores the original view and records failure without editing', async () => {
  const { previewListing } = await script;
  const directory = await mkdtemp(join(tmpdir(), 'store-sync-preview-error-'));
  try {
    const selections = [];
    const adapter = { currentLocale: async () => 'uk', availableLanguages: () => ['en', 'uk'],
      select: async locale => selections.push(locale), description: async () => { throw new Error('Read failed'); } };
    const path = join(directory, 'preview.json');
    await assert.rejects(previewListing(adapter, [{ locale: 'en' }], 'id', path, true), /Read failed/);
    assert.deepEqual(selections, ['en', 'uk']);
    const report = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(report.status, 'failed');
    assert.equal(report.error, 'Read failed');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('store sync validates all current locale assets and fingerprints change by operation mode', async () => {
  const { buildPlan } = await script;
  const textPlan = await buildPlan({ 'text-only': true });
  const listingLanguages = require('node:fs').readdirSync(require('node:path').resolve(__dirname, '../store'), { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  const { isChromeStoreLocale } = require('../scripts/chrome-locales.cjs');
  const interfaceLanguages = Object.keys(require('../scripts/check-locales.cjs').readCatalogs());
  assert.deepEqual(listingLanguages, interfaceLanguages.filter(isChromeStoreLocale).sort());
  assert.equal(textPlan.length, 21);
  assert.deepEqual(textPlan.map(x => x.locale), listingLanguages);
  assert.ok(textPlan.every(x => x.images.length === 0));
  const imageLanguages = listingLanguages.filter(locale => require('node:fs').existsSync(
    require('node:path').resolve(__dirname, '../store', locale, 'screenshots')));
  const full = await buildPlan({ languages: imageLanguages });
  assert.ok(full.every(x => x.images.length === 5));
  const text = await buildPlan({ languages: ['uk'], 'text-only': true });
  assert.equal(text[0].images.length, 0);
  assert.notEqual(text[0].fingerprint, full.find(x => x.locale === 'uk').fingerprint);
  await assert.rejects(buildPlan({ languages: ['zz'] }), /Unsupported locale/);
  await assert.rejects(buildPlan({ languages: ['crh'] }), /Chrome Web Store does not support locale: crh/);
  assert.equal(full.some(x => x.locale === 'crh'), false);
});

test('interface-only store folders are rejected before reading assets or connecting to the dashboard', async () => {
  const { buildPlan } = await script;
  const directory = await mkdtemp(join(tmpdir(), 'store-unsupported-locale-'));
  try {
    await mkdir(join(directory, '_locales/crh'), { recursive: true });
    await mkdir(join(directory, 'store/crh'), { recursive: true });
    await assert.rejects(buildPlan({}, directory), /Chrome Web Store does not support locale: crh/);
    await assert.rejects(buildPlan({ languages: ['crh'], 'text-only': true }, directory), /Chrome Web Store does not support locale: crh/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('retry binds verified content to the extension and operation mode, retaining failed and changed locales', async () => {
  const { retryPlan } = await script;
  const plan = [{ locale: 'en', fingerprint: 'same' }, { locale: 'uk', fingerprint: 'new' }, { locale: 'de', fingerprint: 'same' }];
  const previous = { extensionId: 'id', textOnly: false, locales: [
    { locale: 'en', fingerprint: 'same', status: 'verified' },
    { locale: 'uk', fingerprint: 'old', status: 'verified' },
    { locale: 'de', fingerprint: 'same', status: 'failed' }
  ] };
  assert.deepEqual(retryPlan(plan, previous, 'id', false).map(x => x.locale), ['uk', 'de']);
  assert.throws(() => retryPlan(plan, previous, 'other', false));
  assert.throws(() => retryPlan(plan, previous, 'id', true));
});

test('incomplete adapters and submission controls are rejected before browser edits', async () => {
  const { validateAdapter } = await script;
  const template = require('../store/sync-adapter.example.json');
  assert.throws(() => validateAdapter(template, [{ locale: 'uk' }], false), /needs selector/);
  const config = { localeMode: 'native', localeControl: '#locale', localeSelected: '#selected',
    ready: 'main[data-locale="{locale}"]', description: 'textarea', save: 'button:text-is("Save draft")',
    saved: '#saved', locales: { uk: 'uk' } };
  assert.equal(validateAdapter(config, [{ locale: 'uk' }], true), config);
  assert.throws(() => validateAdapter({ ...config, save: 'button:text-is("Submit for review")' }, [{ locale: 'uk' }], true));
  assert.throws(() => validateAdapter({ ...config, ready: 'textarea' }, [{ locale: 'uk' }], true));
  assert.throws(() => validateAdapter(config, [{ locale: 'en' }], true));
});

test('failure stops before the next locale and writes a usable retry report', async () => {
  const { synchronize } = await script;
  const directory = await mkdtemp(join(tmpdir(), 'store-sync-'));
  try {
    const calls = [];
    const adapter = {
      select: async locale => calls.push(locale), matches: async () => false,
      backup: async () => {}, update: async () => { throw new Error('Upload failed'); }
    };
    const plan = [{ locale: 'uk', fingerprint: 'uk' }, { locale: 'en', fingerprint: 'en' }];
    const report = { runId: 'test', locales: plan.map(x => ({ ...x, status: 'pending' })) };
    const reportPath = join(directory, 'report.json');
    await assert.rejects(synchronize(adapter, plan, report, reportPath, false), /Upload failed/);
    assert.deepEqual(calls, ['uk']);
    const persisted = JSON.parse(await readFile(reportPath, 'utf8'));
    assert.equal(persisted.locales[0].status, 'failed');
    assert.equal(persisted.locales[1].status, 'pending');
    assert.ok(persisted.locales[0].backup);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
