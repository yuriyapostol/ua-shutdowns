const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve, dirname, posix } = require('node:path');
const { extensionFiles, stageExtension } = require('../scripts/extension-package.cjs');
const vm = require('node:vm');
const root = resolve(__dirname, '..');
const read = file => readFileSync(resolve(root, file), 'utf8');
const files = new Set(extensionFiles());

test('release staging preserves translations and sources while removing translator metadata', t => {
  const destination = mkdtempSync(resolve(tmpdir(), 'ua-package-test-'));
  t.after(() => rmSync(destination, { recursive: true, force: true }));
  assert.deepEqual(stageExtension(destination), [...files]);
  for (const file of files) {
    const original = read(file);
    const staged = readFileSync(resolve(destination, file), 'utf8');
    if (/^_locales\/[^/]+\/messages\.json$/.test(file)) {
      const source = JSON.parse(original);
      const catalog = JSON.parse(staged);
      assert.deepEqual(Object.keys(catalog), Object.keys(source));
      assert.equal(staged, JSON.stringify(catalog) + '\n');
      for (const [key, message] of Object.entries(source)) {
        assert.ok(message.description, `${file}: ${key} source context`);
        assert.equal(catalog[key].message, message.message);
        assert.equal(catalog[key].description, undefined);
        assert.deepEqual(catalog[key].placeholders, message.placeholders && Object.fromEntries(
          Object.entries(message.placeholders).map(([name, placeholder]) => [name, { content: placeholder.content }])
        ));
      }
    } else if (file.endsWith('/calendar.json')) {
      const { description, ...calendar } = JSON.parse(original);
      assert.ok(description);
      assert.deepEqual(JSON.parse(staged), calendar);
    } else {
      assert.equal(staged, original, file);
    }
    assert.equal(read(file), original, `${file} source unchanged`);
  }
  const bundle = vm.runInNewContext(readFileSync(resolve(destination, 'i18n-catalogs.js'), 'utf8') +
    '\nJSON.stringify({ catalogs: I18nCatalogs, calendars: I18nCalendars });');
  const { catalogs, calendars } = JSON.parse(bundle);
  assert.equal(Object.keys(catalogs).length, 22);
  for (const catalog of Object.values(catalogs)) {
    for (const message of Object.values(catalog)) {
      assert.equal(message.description, undefined);
      for (const placeholder of Object.values(message.placeholders || {})) assert.deepEqual(Object.keys(placeholder), ['content']);
    }
  }
  assert.equal(calendars.crh.description, undefined);
  assert.ok(calendars.crh.source);
});

test('release staging refuses project paths and nonempty destinations', t => {
  assert.throws(() => stageExtension(root), /outside/);
  assert.throws(() => stageExtension(resolve(root, 'release-stage')), /outside/);
  const destination = mkdtempSync(resolve(tmpdir(), 'ua-package-test-'));
  t.after(() => rmSync(destination, { recursive: true, force: true }));
  writeFileSync(resolve(destination, 'keep.txt'), 'keep');
  assert.throws(() => stageExtension(destination), /empty/);
  assert.equal(readFileSync(resolve(destination, 'keep.txt'), 'utf8'), 'keep');
});

test('release declares every interface language, including Crimean Tatar, and retains runtime translations', async () => {
  assert.ok(files.has('_locales/crh/messages.json'));
  assert.ok(files.has('_locales/crh/calendar.json'));
  assert.ok(files.has('_locales/uk/messages.json'));
  assert.ok(files.has('_locales/pt_PT/messages.json'));
  for (const locale of Object.keys(require('../scripts/check-locales.cjs').readCatalogs())) {
    assert.ok(files.has(`_locales/${locale}/messages.json`), locale);
  }
  assert.ok(files.has('i18n-catalogs.js'));
  const english = JSON.parse(read('_locales/en/messages.json'));
  const chrome = { i18n: { getUILanguage: () => 'en-US', getMessage: key => english[key]?.message || '' },
    storage: { local: { get: async () => ({ interfaceLanguage: 'crh' }) } } };
  const i18n = vm.runInNewContext(read('i18n-catalogs.js') + '\n' + read('i18n.js') + '\nI18n;', { chrome, Intl, Date });
  await i18n.init();
  assert.equal(i18n.language, 'crh');
  assert.ok(i18n.languages.some(language => language.value === 'crh' && language.label === 'Qırımtatarca'));
  assert.equal(i18n.t('home_screen_title'), 'Elektrik kesintileri cedveli');
  assert.equal(i18n.formatDate('2026-11-23'), '23.11.2026');
  assert.match(i18n.sharedDate('2026-11-23'), /noyabr/);
});

function included(reference, from = 'manifest.json') {
  if (/^(?:[a-z]+:|#|\/\/)/i.test(reference)) return;
  const path = posix.normalize(posix.join(dirname(from), reference.split(/[?#]/)[0]));
  assert.ok(files.has(path), `${from} references unpackaged asset ${path}`);
}

test('release includes every manifest entry point, popup script and nested stylesheet asset', () => {
  for (const file of files) assert.ok(existsSync(resolve(root, file)), 'Missing package file: ' + file);
  const manifest = JSON.parse(read('manifest.json'));
  included(manifest.background.service_worker);
  included(manifest.action.default_popup);
  for (const icon of Object.values(manifest.icons)) included(icon);
  for (const content of manifest.content_scripts) {
    for (const file of [...(content.js || []), ...(content.css || [])]) included(file);
  }
  for (const file of files) {
    if (file.endsWith('.html')) {
      for (const [, reference] of read(file).matchAll(/(?:src|href)="([^"]+)"/g)) included(reference, file);
    } else if (file.endsWith('.css')) {
      for (const [, reference] of read(file).matchAll(/url\(["']?([^\s"')]+)["']?\)/g)) included(reference, file);
    } else if (/\.(?:js|mjs)$/.test(file) && file !== 'i18n-catalogs.js') {
      const source = read(file);
      for (const [, args] of source.matchAll(/importScripts\(([^)]+)\)/g)) {
        for (const [, reference] of args.matchAll(/["']([^"']+)["']/g)) included(reference, file);
      }
      for (const [, reference] of source.matchAll(/\bimport\s*(?:\(\s*|[^;\n]*?\bfrom\s*|\s*)["']([^"']+)["']/g)) included(reference, file);
    }
  }
});
