#!/usr/bin/env node
// Browser-only listing updates. Package upload and review submission are deliberately separate.
import { readFile, readdir, mkdir, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { screens, pngSize } from './store-screenshots.mjs';
import chromeLocales from './chrome-locales.cjs';

const { isChromeStoreLocale } = chromeLocales;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const normalize = value => value.replace(/\r\n/g, '\n').trim();

export function options(args) {
  const { values } = parseArgs({ args, options: {
    'extension-id': { type: 'string' }, config: { type: 'string' },
    languages: { type: 'string' }, 'browser-url': { type: 'string', default: 'http://127.0.0.1:9222' },
    output: { type: 'string', default: join(root, '.store-sync') },
    timeout: { type: 'string', default: '30' },
    apply: { type: 'boolean' }, inspect: { type: 'boolean' }, preview: { type: 'boolean' },
    'retry-failed': { type: 'boolean' }, 'text-only': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' }
  } });
  const url = new URL(values['browser-url']);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password) {
    throw new Error('--browser-url must be a local HTTP debugging endpoint.');
  }
  if (values['extension-id'] && !/^[a-p]{32}$/.test(values['extension-id'])) throw new Error('Invalid extension ID.');
  if ([values.apply, values.inspect, values.preview].filter(Boolean).length > 1) throw new Error('Choose --apply, --preview or --inspect.');
  if (values['retry-failed'] && !values.apply) throw new Error('--retry-failed requires --apply.');
  const timeout = Number(values.timeout) * 1000;
  if (!Number.isFinite(timeout) || timeout <= 0) throw new Error('Invalid timeout.');
  const languages = values.languages === undefined ? undefined : [...new Set(values.languages.split(',').map(s => s.trim()))];
  if (languages?.some(s => !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(s))) throw new Error('Invalid language list.');
  return { ...values, languages, timeout, output: resolve(values.output) };
}

export async function buildPlan(config, projectRoot = root) {
  const catalogs = (await readdir(join(projectRoot, '_locales'), { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).map(entry => entry.name);
  const available = (await readdir(join(projectRoot, 'store'), { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  const languages = config.languages ?? available;
  const plan = [];
  for (const locale of languages) {
    if (!catalogs.includes(locale)) throw new Error(`Unsupported locale: ${locale}`);
    if (!isChromeStoreLocale(locale)) throw new Error(`Chrome Web Store does not support locale: ${locale}. This translation is available only inside the extension.`);
    if (!available.includes(locale)) throw new Error(`No store listing for locale: ${locale}. Add store/${locale}/description.txt first.`);
    const catalog = JSON.parse(await readFile(join(projectRoot, '_locales', locale, 'messages.json'), 'utf8'));
    const name = catalog.extension_name.message;
    const summary = catalog.extension_description.message;
    const description = normalize(await readFile(join(projectRoot, 'store', locale, 'description.txt'), 'utf8'));
    if (!name.trim() || name.length > 75 || !summary.trim() || summary.length > 132 || !description || description.length > 16000) {
      throw new Error(`${locale}: invalid or overlong store text.`);
    }
    const images = [];
    if (!config['text-only']) for (const screen of screens) {
      const path = join(projectRoot, 'store', locale, 'screenshots', screen + '.png');
      const bytes = await readFile(path);
      const size = pngSize(bytes);
      if (size.width !== 1280 || size.height !== 800) throw new Error(`${path}: expected 1280×800 PNG.`);
      images.push({ path, sha256: hash(bytes) });
    }
    plan.push({ locale, name, summary, description, images,
      fingerprint: hash(JSON.stringify({ name, summary, description, images: images.map(i => i.sha256) })) });
  }
  return plan;
}

export function validateAdapter(config, plan, textOnly) {
  const required = ['localeControl', 'localeSelected', 'ready', 'description', 'save'];
  if (!config.verifySavedInNewPage) required.push('saved');
  if (!textOnly) required.push('screenshots', 'screenshotImages', 'removeScreenshot', 'upload');
  for (const key of required) if (typeof config[key] !== 'string' || !config[key].trim() || config[key].includes('TODO_')) throw new Error(`Adapter needs selector: ${key}`);
  if (!['native', 'custom'].includes(config.localeMode)) throw new Error('Adapter localeMode must be native or custom.');
  if (config.localeMode === 'custom' && !config.localeOption?.includes('{locale}')) throw new Error('localeOption must contain {locale}.');
  if (!config.ready.includes('{locale}')) throw new Error('ready must contain {locale} and identify the loaded locale, not only the dropdown.');
  for (const { locale } of plan) if (typeof config.locales?.[locale] !== 'string' || !config.locales[locale]) throw new Error(`Adapter lacks locale mapping: ${locale}`);
  // The synchronizer only saves drafts. Do not map these controls to submission actions.
  if (/publish|submit|review|публіку|перевірку/i.test(config.save)) throw new Error('save must target Save draft, not review submission.');
  return config;
}

async function until(read, description, timeout) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try { if (await read()) return; } catch (error) { last = error; }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`Timed out: ${typeof description === 'function' ? description() : description}${last ? ` (${last.message})` : ''}`);
}

// Runs inside Chrome. Keep decoding and comparisons in one color-managed canvas
// context, and keep this function independent of Node globals.
export async function compareImageSources({ sources, tolerance = {} }) {
  const decode = async source => {
    const image = new Image(); image.src = source;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    return { width: canvas.width, height: canvas.height,
      pixels: context.getImageData(0, 0, canvas.width, canvas.height).data };
  };
  const [actual, expected] = await Promise.all(sources.map(decode));
  if (actual.width !== expected.width || actual.height !== expected.height) {
    return { matches: false, reason: 'dimensions', actual: [actual.width, actual.height], expected: [expected.width, expected.height] };
  }
  let maxDifference = 0, totalDifference = 0, alphaMatches = true;
  for (let i = 0; i < actual.pixels.length; i++) {
    const difference = Math.abs(actual.pixels[i] - expected.pixels[i]);
    if (i % 4 === 3) { if (difference) alphaMatches = false; }
    else { maxDifference = Math.max(maxDifference, difference); totalDifference += difference; }
  }
  const meanDifference = totalDifference / (actual.width * actual.height * 3);
  return { matches: alphaMatches && maxDifference <= (tolerance.maxChannelDifference ?? 0) &&
      meanDifference <= (tolerance.meanChannelDifference ?? 0),
    reason: 'pixels', maxDifference, meanDifference, alphaMatches };
}

export class ListingPage {
  constructor(page, config, timeout = 30000) {
    this.page = page;
    this.config = config;
    this.timeout = timeout;
    page.setDefaultTimeout(timeout);
  }
  selector(key, locale) {
    return this.config[key].replaceAll('{locale}', this.config.locales[locale]);
  }
  async one(key, locale) {
    const locator = this.page.locator(this.selector(key, locale));
    await locator.waitFor({ state: 'attached' });
    if (await locator.count() !== 1) throw new Error(`${key}: selector must match exactly one element.`);
    return locator;
  }
  async select(locale) {
    const control = await this.one('localeControl', locale);
    if (this.config.localeMode === 'native') await control.selectOption(this.config.locales[locale]);
    else {
      await control.click();
      await (await this.one('localeOption', locale)).click();
    }
    await until(async () => {
      const selected = await this.one('localeSelected', locale);
      const value = this.config.localeSelectedAttribute
        ? await selected.getAttribute(this.config.localeSelectedAttribute) : await selected.innerText();
      return value?.trim() === this.config.locales[locale];
    }, `selected locale ${locale}`, this.timeout);
    await (await this.one('ready', locale)).waitFor({ state: 'visible' });
    await (await this.one('description', locale)).waitFor({ state: 'visible' });
  }
  async description(locale) { return normalize(await (await this.one('description', locale)).inputValue()); }
  availableLanguages() { return Object.keys(this.config.locales); }
  async currentLocale() {
    for (const [locale, expected] of Object.entries(this.config.locales)) {
      const selected = this.page.locator(this.selector('localeSelected', locale));
      if (await selected.count() !== 1) continue;
      const value = this.config.localeSelectedAttribute
        ? await selected.getAttribute(this.config.localeSelectedAttribute) : await selected.innerText();
      if (value?.trim() === expected) return locale;
    }
    throw new Error('Cannot determine current listing language.');
  }
  async imageBytes(image) {
    const src = await image.getAttribute(this.config.imageSourceAttribute || 'src');
    if (!src) throw new Error('Screenshot has no image source.');
    const url = new URL(src, this.page.url());
    if (['http:', 'https:'].includes(url.protocol) && this.config.imageSourceSuffix) url.href += this.config.imageSourceSuffix;
    if (!['https:', 'http:', 'data:', 'blob:'].includes(url.protocol)) throw new Error('Unsupported screenshot URL.');
    // Browser fetch includes the current session and also supports pending blob uploads.
    const base64 = await this.page.evaluate(async ({ url, credentials, timeout }) => {
      const response = await fetch(url, { credentials, signal: AbortSignal.timeout(timeout) });
      if (!response.ok) throw new Error(`Image download failed: ${response.status}`);
      const blob = await response.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }, { url: url.href, credentials: this.config.imageCredentials || 'include', timeout: this.timeout });
    return Buffer.from(base64, 'base64');
  }
  async images(locale) {
    const section = await this.one('screenshots', locale);
    const images = section.locator(this.config.screenshotImages);
    if (await images.count() > 5) throw new Error('More than five screenshots; check the localized section selector.');
    return images;
  }
  async compareImage(image, expected) {
    const bytes = await this.imageBytes(image);
    if (hash(bytes) === expected.sha256) return { matches: true, reason: 'sha256' };
    const original = await readFile(expected.path);
    return this.page.evaluate(compareImageSources, {
      sources: [bytes, original].map(buffer => 'data:image/png;base64,' + buffer.toString('base64')),
      tolerance: this.config.imageTolerance
    });
  }
  async imageMatches(image, expected) {
    return (await this.compareImage(image, expected)).matches;
  }
  async imagesMatch(item) {
    const images = await this.images(item.locale);
    if (await images.count() !== item.images.length) return false;
    for (let i = 0; i < item.images.length; i++) {
      if (!await this.imageMatches(images.nth(i), item.images[i])) return false;
    }
    return true;
  }
  async backup(item, directory, textOnly) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(join(directory, 'description.txt'), await this.description(item.locale), { mode: 0o600 });
    if (textOnly) return;
    const images = await this.images(item.locale);
    for (let i = 0; i < await images.count(); i++) {
      await writeFile(join(directory, `screenshot-${i + 1}.image`), await this.imageBytes(images.nth(i)), { mode: 0o600 });
    }
  }
  async matches(item, textOnly) {
    if (await this.description(item.locale) !== item.description) return false;
    return textOnly || await this.imagesMatch(item);
  }
  async update(item, textOnly) {
    const locale = item.locale;
    // Resolve controls before the first edit, so adapter errors fail early.
    await this.one('description', locale);
    await this.one('save', locale);
    if (!textOnly && !await this.imagesMatch(item)) {
      const section = await this.one('screenshots', locale);
      const images = await this.images(locale);
      let count = await images.count();
      // A failed upload may have left a correct prefix in the current draft.
      // Keep it and replace only the first mismatching image and those after it.
      let keep = 0;
      while (keep < Math.min(count, item.images.length) && await this.imageMatches(images.nth(keep), item.images[keep])) keep++;
      while (count > keep) {
        const buttons = section.locator(this.config.removeScreenshot);
        if (await buttons.count() !== count) throw new Error('Each screenshot must have exactly one remove control.');
        await buttons.last().click();
        let confirmed = false;
        await until(async () => {
          if (await images.count() === count - 1) return true;
          if (this.config.removeScreenshotDialog && !confirmed) {
            const dialog = this.page.locator(this.config.removeScreenshotDialog);
            if (await dialog.count() === 1 && await dialog.isVisible()) {
              const confirm = dialog.locator(this.config.confirmScreenshotRemoval);
              if (await confirm.count() !== 1) throw new Error('Cannot identify the image removal confirmation.');
              await confirm.click();
              confirmed = true;
            }
          }
          return false;
        }, 'screenshot removal', this.timeout);
        count--;
      }
      const upload = await this.one('upload', locale);
      // Wait and check each upload separately so completion order cannot reorder the gallery.
      for (let i = keep; i < item.images.length; i++) {
        await upload.setInputFiles(item.images[i].path);
        let observation;
        await until(async () => {
          const count = await images.count();
          observation = { count, expectedCount: i + 1 };
          if (count !== i + 1) return false;
          observation.comparison = await this.compareImage(images.nth(i), item.images[i]);
          return observation.comparison.matches;
        }, () => `uploaded screenshot ${i + 1}; last check: ${JSON.stringify(observation)}`, this.timeout);
      }
    }
    await (await this.one('description', locale)).fill(item.description);
    if (this.config.verifySavedInNewPage) {
      await (await this.one('save', locale)).click();
      // Google does not always show a visible save notification. Verify the
      // server's draft in a separate tab before reloading the edited form.
      const verification = await this.page.context().newPage();
      try {
        const reader = new ListingPage(verification, this.config, this.timeout);
        await until(async () => {
          await verification.goto(this.page.url(), { waitUntil: 'domcontentloaded', timeout: this.timeout });
          await reader.select(locale);
          return reader.matches(item, textOnly);
        }, `persisted draft for ${locale}`, this.timeout);
      } finally { await verification.close(); }
    } else {
      const saved = this.page.locator(this.selector('saved', locale));
      if (await saved.isVisible()) throw new Error('saved indicator is already visible; configure a fresh save completion indicator.');
      await (await this.one('save', locale)).click();
      await saved.waitFor({ state: 'visible' });
    }
    // A successful click is insufficient: verify data loaded from the saved draft.
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.select(locale);
    if (!await this.matches(item, textOnly)) throw new Error('Saved draft differs from local description or ordered image hashes.');
  }
}

// Observed on the real dashboard in both English and Ukrainian. Attribute names
// identify controls independently of translated labels or generated element IDs.
export async function discoverGoogleAdapter(page) {
  const language = '[jsname="mNEYde"]';
  const gallery = '[data-image-upload-type="4"]:not([data-is-global="true"])';
  const selectors = {
    localeControl: `${language} [role="combobox"]`,
    description: 'article textarea[maxlength="16000"]',
    screenshots: gallery,
    upload: `${gallery} input[type="file"]`,
    save: 'button[jsname="C1j2ef"]'
  };
  for (const [key, selector] of Object.entries(selectors)) {
    // Google's upload input is created lazily and can be absent in a full
    // gallery. It is only required after any necessary removals, before upload.
    if (key === 'upload') continue;
    await page.locator(selector).waitFor({ state: 'attached' });
    if (await page.locator(selector).count() !== 1) throw new Error(`Google dashboard layout changed: cannot identify ${key}. Run --inspect for diagnostics.`);
  }
  const saveText = (await page.locator(selectors.save).innerText()).trim();
  if (!/^(Зберегти чернетку|Save draft)$/i.test(saveText)) throw new Error('Cannot identify the draft-only save action in this dashboard language.');
  const codes = await page.locator(`${language} [role="option"][data-value]`).evaluateAll(options => options.map(o => o.getAttribute('data-value')));
  if (!codes.length || new Set(codes).size !== codes.length || codes.some(code => !/^[a-z]{2,3}(?:[_-][A-Za-z]{2,4})?$/.test(code))) throw new Error('Cannot identify listing language codes.');
  // Package directories use underscores (pt_PT); the dashboard uses BCP 47
  // hyphens (pt-PT). Keep the original value for selectors and form checks.
  const locales = Object.fromEntries(codes.map(code => [code.replaceAll('-', '_'), code]));
  if (Object.keys(locales).length !== codes.length) throw new Error('Ambiguous listing language codes.');
  return {
    ...selectors, localeMode: 'custom',
    localeOption: `${language} [role="option"][data-value="{locale}"]`,
    localeSelected: `${language} [role="option"][aria-selected="true"]`,
    localeSelectedAttribute: 'data-value', locales,
    ready: 'article section:has(textarea[maxlength="16000"]):has(p:text-matches("[–—-]\\\\s*{locale}$"))',
    screenshotImages: '[data-image-key]:visible:has(img)',
    removeScreenshot: '[data-image-key]:visible [role="button"][jsname="LCoeQd"]',
    removeScreenshotDialog: '[role="dialog"]:visible:has(h2:has-text("Видалити зображення")), [role="dialog"]:visible:has(h2:has-text("Delete image")), [role="dialog"]:visible:has(h2:has-text("Remove image"))',
    confirmScreenshotRemoval: 'button[data-mdc-dialog-action="ok"]',
    imageSourceAttribute: 'data-image-key', imageSourceSuffix: '=s0', imageCredentials: 'omit',
    // Observed Google PNG conversion: max RGB delta 9/255, mean 0.148/255.
    // Preserve dimensions and alpha exactly. Both RGB bounds must pass, so
    // localized text, reordered images and small content changes still fail.
    imageTolerance: { maxChannelDifference: 12, meanChannelDifference: 0.25 },
    verifySavedInNewPage: true
  };
}

export function chooseDashboard(pages, extensionId) {
  const candidates = pages.flatMap(page => {
    let url;
    try { url = new URL(page.url()); } catch { return []; }
    if (url.protocol !== 'https:' || url.hostname !== 'chrome.google.com') return [];
    const match = url.pathname.match(/^\/webstore\/devconsole\/[^/]+\/([a-p]{32})\/edit(?:\/listing)?\/?$/);
    return match && (!extensionId || match[1] === extensionId) ? [{ page, extensionId: match[1] }] : [];
  });
  if (candidates.length !== 1) throw new Error('Open exactly one Store listing tab for the extension in the Chrome profile used for screenshots (port 9222). Use --extension-id if other extensions are open.');
  return candidates[0];
}

export function requireLanguages(adapter, plan) {
  const missing = plan.filter(item => !adapter.availableLanguages().includes(item.locale)).map(item => item.locale);
  if (missing.length) throw new Error(`These languages are missing from the uploaded extension package: ${missing.join(', ')}. Upload the new ZIP on the Package tab first, or choose existing --languages. No drafts changed.`);
}

export async function previewListing(adapter, plan, extensionId, reportPath, textOnly) {
  const originalLocale = await adapter.currentLocale();
  const report = { extensionId, textOnly, mode: 'preview', status: 'running', locales: [] };
  try {
    for (const item of plan) {
      if (!adapter.availableLanguages().includes(item.locale)) {
        report.locales.push({ locale: item.locale, status: 'needs-package-upload' });
        console.log(`${item.locale}: upload the new extension ZIP first`);
        continue;
      }
      await adapter.select(item.locale);
      const descriptionMatches = await adapter.description(item.locale) === item.description;
      const screenshotsMatch = textOnly ? null : await adapter.imagesMatch(item);
      const row = { locale: item.locale, descriptionMatches, screenshotsMatch,
        status: descriptionMatches && (textOnly || screenshotsMatch) ? 'unchanged' : 'would-update' };
      report.locales.push(row);
      console.log(`${item.locale}: description ${descriptionMatches ? 'unchanged' : 'would update'}${textOnly ? '' : `, screenshots ${screenshotsMatch ? 'unchanged' : 'would update'}`}`);
    }
    report.status = 'complete';
  } catch (error) {
    report.status = 'failed';
    report.error = error.message;
    throw error;
  } finally {
    // A preview only changes the current view. Do not reload or discard user's form edits.
    try { await adapter.select(originalLocale); }
    finally { await writeReport(reportPath, report); }
  }
  return report;
}

export async function writeReport(path, report) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path + '.tmp', JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  await rename(path + '.tmp', path);
}

export function retryPlan(plan, previous, extensionId, textOnly) {
  if (previous.extensionId !== extensionId || previous.textOnly !== textOnly) throw new Error('Retry report belongs to another extension or mode.');
  return plan.filter(item => !previous.locales.some(row => row.locale === item.locale && row.status === 'verified' && row.fingerprint === item.fingerprint));
}

export async function synchronize(adapter, plan, report, reportPath, textOnly) {
  await writeReport(reportPath, report);
  for (const item of plan) {
    const row = report.locales.find(row => row.locale === item.locale);
    try {
      console.log(`${item.locale}: checking draft…`);
      await adapter.select(item.locale);
      if (!await adapter.matches(item, textOnly)) {
        row.backup = join(dirname(reportPath), 'backups', report.runId, item.locale);
        await adapter.backup(item, row.backup, textOnly);
        row.status = 'updating';
        await writeReport(reportPath, report);
        await adapter.update(item, textOnly);
      }
      row.status = 'verified';
      console.log(`${item.locale}: verified`);
    } catch (error) {
      row.status = 'failed';
      row.error = error.message;
      // Stop here: a failed form may contain unsaved edits. Never switch language after failure.
      await writeReport(reportPath, report);
      throw new Error(`${item.locale}: ${error.message}. Inspect the open draft before retrying.`, { cause: error });
    }
    await writeReport(reportPath, report);
  }
}

async function main() {
  const config = options(process.argv.slice(2));
  if (config.help) {
    console.log(`Validate all files: npm run store:sync
Compare open dashboard without edits: npm run store:sync -- --preview
Save drafts (never submits): npm run store:sync -- --apply
Uses the running screenshot browser on port 9222; detects the extension and controls.
Options: --extension-id ID --languages uk,en --text-only --retry-failed --output DIR --timeout 30
Quick guide: store/SYNC.uk.md. Does not submit for review.`);
    return;
  }
  let plan = config.inspect ? [] : await buildPlan(config);
  for (const item of plan) console.log(`${item.locale}: ${item.description.length} characters, ${item.images.length} screenshots, ${item.fingerprint.slice(0, 12)}`);
  if (!config.apply && !config.inspect && !config.preview) return;
  const textOnly = Boolean(config['text-only']);
  const adapterConfig = config.config ? JSON.parse(await readFile(resolve(config.config), 'utf8')) : null;
  const reportPath = join(config.output, 'report.json');
  const previous = config['retry-failed'] ? JSON.parse(await readFile(reportPath, 'utf8')) : null;
  const { chromium } = await import('playwright');
  const browser = await chromium.connectOverCDP(config['browser-url'], { timeout: config.timeout });
  try {
    const { page, extensionId } = chooseDashboard(browser.contexts().flatMap(context => context.pages()), config['extension-id']);
    console.log(`Chrome Web Store: ${extensionId}`);
    if (config.inspect) {
      await mkdir(config.output, { recursive: true, mode: 0o700 });
      await writeFile(join(config.output, 'dashboard.txt'), await page.locator('body').ariaSnapshot(), { mode: 0o600 });
      await writeFile(join(config.output, 'controls.json'), JSON.stringify(await page.locator('input,textarea,select,button,[role="combobox"],[role="option"]').evaluateAll(nodes => nodes.map(n => ({
        tag: n.tagName, id: n.id, role: n.getAttribute('role'), label: n.getAttribute('aria-label'),
        type: n.getAttribute('type'), text: n.textContent?.trim().slice(0, 160), outerHTML: n.outerHTML.slice(0, 1600)
      }))), null, 2), { mode: 0o600 });
      console.log(`Inspection saved to ${config.output}; no fields changed.`);
      return;
    }
    const discovered = adapterConfig || await discoverGoogleAdapter(page);
    const availablePlan = plan.filter(item => Object.hasOwn(discovered.locales || {}, item.locale));
    const adapter = new ListingPage(page, validateAdapter(discovered, availablePlan, textOnly), config.timeout);
    if (config.preview) {
      const previewPath = join(config.output, 'preview.json');
      await previewListing(adapter, plan, extensionId, previewPath, textOnly);
      console.log(`Preview complete; no fields changed or saved. Report: ${previewPath}`);
      return;
    }
    requireLanguages(adapter, plan);
    if (previous) plan = retryPlan(plan, previous, extensionId, textOnly);
    if (!plan.length) { console.log('No failed, pending or changed locales to retry.'); return; }
    const runId = new Date().toISOString().replaceAll(/[:.]/g, '-');
    const report = { extensionId, textOnly, runId, locales: plan.map(({ locale, fingerprint }) => ({ locale, fingerprint, status: 'pending' })) };
    // Keep completed rows when retrying a subset so further retries retain their history.
    if (previous) report.locales.push(...previous.locales.filter(row => !plan.some(item => item.locale === row.locale)));
    await synchronize(adapter, plan, report, reportPath, textOnly);
    console.log(`Drafts saved and verified. Report: ${reportPath}. Submit for review in the dashboard after checking the preview.`);
  } finally {
    // For connectOverCDP, close disconnects this client and leaves Chrome running.
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
