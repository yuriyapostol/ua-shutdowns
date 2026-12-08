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
