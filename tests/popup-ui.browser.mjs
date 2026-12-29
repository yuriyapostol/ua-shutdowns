import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
const require = createRequire(import.meta.url);
const { previewHtml } = require('./popup-preview.cjs');
const { readCatalogs } = require('../scripts/check-locales.cjs');

// Run the existing interaction scenarios against the real DOM and local fonts.
// Each scenario receives fresh in-memory extension state and a fake clipboard.
test('popup screens retain behavior, typography and local QR generation', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ua-popup-ui-'));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
    for (const scenario of ['popup', 'schedule-dates', 'copy-schedule', 'address-identity', 'archive-retention']) {
      const file = join(directory, scenario + '.html');
      await writeFile(file, previewHtml({ history: scenario === 'schedule-dates' }));
      const page = await browser.newPage({ viewport: { width: 440, height: 620 } });
      try {
        await page.goto(pathToFileURL(file).href);
        await page.waitForFunction(() => !document.getElementById('add-address').disabled);
        await page.evaluate(() => document.fonts.ready);
        assert.deepEqual(await page.evaluate(() => window.previewErrors), [], scenario + ': initialization');
        assert.deepEqual(await page.locator('body, body *').evaluateAll(elements =>
          [...new Set(elements.map(element => getComputedStyle(element).fontFamily))]),
          ['Roboto, Arial, sans-serif'], scenario + ': one font across all elements');
        assert.equal(await page.evaluate(() => [...document.fonts].every(font => font.status === 'loaded')), true);
        const source = await readFile(new URL('./' + scenario + '.browser.js', import.meta.url), 'utf8');
        const result = await page.evaluate(source => (0, eval)('(' + source + ')')(), source);
        assert.equal(result.passed, true, scenario);
        assert.deepEqual(await page.evaluate(() => window.previewErrors), [], scenario + ': runtime');
      } finally { await page.close(); }
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('emergency status replaces suspended schedules in the cards and in shared text', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ua-popup-emergency-'));
  let browser;
  try {
    const file = join(directory, 'popup.html');
    await writeFile(file, previewHtml({ history: true }));
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 440, height: 620 } });
    await page.goto(pathToFileURL(file).href);
    const kyivRegion = page.locator('.address-group').filter({ hasText: 'Обухів' });
    const odesaRegion = page.locator('.address-group').filter({ hasText: 'Одеса' });
    const shareText = page.locator('#share-text');
    const notice = 'Екстрені відключення. Графік не діє.';
    await kyivRegion.locator('.share-schedule:enabled').first().click();
    const editedText = (await shareText.inputValue()) + '\nМоя примітка';
    await shareText.fill(editedText);
    const setStatus = (status, region = 'krem') => page.evaluate(({ status, region }) => chrome.storage.local.set({
      ['dtek-schedule-status:' + region]: { status, observedAt: Date.now() }
    }), { status, region });
    await setStatus('emergency');
    assert.equal(await shareText.isVisible(), true);
    assert.ok((await shareText.inputValue()).endsWith(notice));
    assert.doesNotMatch(await shareText.inputValue(), /\d\d:\d\d|Моя примітка/);
    await page.locator('#share-template-next').click();
    const compactText = await shareText.inputValue();
    assert.ok(compactText.endsWith(notice));
    assert.doesNotMatch(compactText, /\d\d:\d\d/);
    await page.locator('#share-qr svg').waitFor();
    await page.locator('#copy-shared-schedule').click();
    assert.equal(await page.evaluate(() => window.copiedSchedules.at(-1)), compactText);
    await setStatus('regular');
    await page.locator('#share-template-previous').click();
    assert.equal(await shareText.inputValue(), editedText);
    await setStatus('emergency');
    await page.locator('#nav-back').click();
    assert.equal(await kyivRegion.locator('.address-card [role="status"]').count(), 2);
    assert.equal(await kyivRegion.locator(':scope > [role="status"]').count(), 0);
    assert.equal(await kyivRegion.locator('.share-schedule:enabled').count(), 2);
    assert.equal(await kyivRegion.locator('.outage-interval').count(), 0);
    assert.equal(await odesaRegion.getByRole('status').count(), 0);
    assert.equal(await odesaRegion.locator('.share-schedule:enabled').count(), 0);
    await setStatus('emergency', 'oem');
    await odesaRegion.locator('.share-schedule:enabled').click();
    assert.ok((await shareText.inputValue()).endsWith(notice));
    await page.locator('#nav-back').click();
    await page.locator('#date-tomorrow').click();
    assert.equal(await kyivRegion.locator('.share-schedule:enabled').count(), 2);
    assert.equal(await kyivRegion.locator('.address-card [role="status"]').count(), 2);
    await page.locator('#date-today').click();
    await page.locator('#date-previous').click();
    assert.equal(await kyivRegion.getByRole('status').count(), 0);
    assert.equal(await kyivRegion.locator('.outage-interval').count(), 1);
    await page.locator('#date-today').click();
    await kyivRegion.locator('.share-schedule:enabled').first().click();
    assert.ok((await shareText.inputValue()).endsWith(notice));
    await setStatus('regular');
    assert.doesNotMatch(await shareText.inputValue(), /Екстрені відключення/);
    await page.locator('#nav-back').click();
    assert.equal(await kyivRegion.getByRole('status').count(), 0);
    assert.ok(await kyivRegion.locator('.outage-interval').count());
    assert.deepEqual(await page.evaluate(() => window.previewErrors), []);
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('all translations render settings, calendar, address hints and both sharing templates', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ua-popup-locales-'));
  const catalogs = readCatalogs();
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 440, height: 620 }, timezoneId: 'Europe/Kyiv' });
    for (const language of Object.keys(catalogs)) {
      const catalog = catalogs[language];
      const file = join(directory, language + '.html');
      const observedAt = Date.UTC(2026, 10, 19, 9, 7);
      await writeFile(file, previewHtml({ interfaceLanguage: 'system', uiLocale: 'uk', observedAt,
        preferredLanguages: ['ja', catalog.locale_language.message] }));
      await page.goto(pathToFileURL(file).href);
      await page.waitForFunction(() => !document.getElementById('add-address').disabled);
      assert.equal(await page.locator('html').getAttribute('lang'), catalog.locale_language.message, language);
      assert.equal(await page.locator('#screen-title').textContent(), catalog.home_screen_title.message);
      const refresh = page.locator('.address-refresh').first();
      const tooltip = await refresh.getAttribute('title');
      if (language === 'crh') {
        assert.equal(tooltip, 'Yañartıldı: 19 noyabr 2026, 11:07');
      } else {
        const fullTime = await page.evaluate(({ locale, observedAt }) =>
          new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(observedAt)),
        { locale: catalog.locale_format.message, observedAt });
        assert.equal(tooltip, catalog.address_last_updated.message.replace(/\$TIME\$/gi, fullTime), language);
      }
      assert.ok((await refresh.getAttribute('aria-label')).includes(tooltip), language);
      const continuation = catalog.date_shortcuts_sentence_prefix.message + catalog.date_shortcut_today.message + ', ' +
        catalog.date_shortcut_tomorrow.message + ' ' + catalog.date_shortcuts_sentence_join.message + catalog.date_shortcut_other.message;
      assert.equal((await page.locator('.date-shortcuts').textContent()).replace(/\s+/g, ' ').trim(), continuation, language);
      await page.locator('#date-tomorrow').click();
      assert.equal(await page.locator('#date-tomorrow').getAttribute('aria-pressed'), 'true');
      await page.locator('#date-today').click();
      assert.equal(await page.locator('#date-today').getAttribute('aria-pressed'), 'true');
      await page.locator('#date-other').click();
      assert.equal(await page.locator('#calendar-month option').count(), 12);
      assert.equal(await page.locator('#calendar-grid [role="columnheader"]').count(), 7);
      assert.ok(await page.locator('#calendar-grid button').count() >= 28);
      if (language === 'crh') {
        assert.equal(await page.locator('#calendar-month option').first().textContent(), 'yanvar');
        assert.deepEqual(await page.locator('#calendar-grid [role="columnheader"]').allTextContents(),
          ['be', 'sa', 'ça', 'ca', 'cu', 'ce', 'bz']);
        assert.doesNotMatch(await page.locator('#calendar-grid button').first().getAttribute('aria-label'),
          /Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|December/);
      }
      await page.keyboard.press('Escape');
      await page.locator('.share-schedule:not(:disabled)').first().click();
      await page.waitForFunction(() => document.getElementById('share-text').value.includes('01:00'));
      const full = await page.locator('#share-text').inputValue();
      assert.match(full, /Обухів/);
      assert.match(full, /4\.1/);
      assert.doesNotMatch(full, /\$[A-Z_]+\$/);
      await page.locator('#share-template-next').click();
      const compact = await page.locator('#share-text').inputValue();
      assert.doesNotMatch(compact, /Обухів|4\.1|\$[A-Z_]+\$/);
      assert.match(compact, /01:00 – 02:00/);
      await page.locator('#nav-back').click();
      await page.locator('#open-settings').click();
      assert.equal(await page.locator('#screen-title').textContent(), catalog.settings_screen_title.message);
      await page.selectOption('#interface-language', language);
      assert.equal(await page.locator('#interface-language').inputValue(), language);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, language + ': settings width');
      await page.locator('#nav-back').click();
      await page.locator('#add-address').click();
      assert.equal(await page.locator('[data-i18n="address_form_language_hint"]').textContent(), catalog.address_form_language_hint.message);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, language + ': address form width');
      assert.deepEqual(await page.evaluate(() => window.previewErrors), [], language);
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
