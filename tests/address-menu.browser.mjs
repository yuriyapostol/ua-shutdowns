import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
const require = createRequire(import.meta.url);
const { fixtureState } = require('./storage-fixture.cjs');
const root = new URL('../', import.meta.url);

test('address menu supports ordering, keyboard, editing and confirmed deletion', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 440, height: 620 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('http://localhost/**', async route => {
      const path = new URL(route.request().url()).pathname.slice(1);
      const body = await readFile(new URL(path, root));
      const contentType = path.endsWith('.js') || path.endsWith('.mjs') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.svg') ? 'image/svg+xml' : path.endsWith('.html') ? 'text/html' : 'application/octet-stream';
      await route.fulfill({ body, contentType });
    });
    const state = fixtureState([
      { id: 'first', region: 'krem', city: 'Обухів', street: 'Миру', house: '1' },
      { id: 'other', region: 'oem', city: 'Білгород-Дністровський', street: 'Миру', house: '2' },
      { id: 'second', region: 'krem', city: 'Обухів', street: 'Миру', house: '3' }
    ]);
    await page.addInitScript(({ data, catalog }) => {
      const initial = JSON.parse(localStorage.getItem('previewData') || 'null') || data;
      window.previewData = initial;
      const storage = data => ({
        async get() { return structuredClone(data); },
        async set(value) { if (window.failWrites) throw Error('Storage unavailable'); Object.assign(data, structuredClone(value)); if (data === initial) localStorage.setItem('previewData', JSON.stringify(data)); },
        async remove(key) { delete data[key]; }
      });
      window.chrome = {
        storage: { local: storage(initial), session: storage({}), onChanged: { addListener() {} } },
        i18n: { getUILanguage: () => 'uk', getMessage: key => catalog[key]?.message || '' },
        runtime: { getManifest: () => ({ version: '1.0.0' }), onMessage: { addListener() {} }, sendMessage: async message => {
          if (message.type === 'open-address' && window.pendingRefresh) return window.pendingRefresh;
          return { ok: true };
        }, getURL: path => 'http://localhost/' + path },
        tabs: { query: async () => [], onActivated: { addListener() {} }, onUpdated: { addListener() {} } }
      };
    }, { data: { scheduleData: state, interfaceLanguage: 'uk' }, catalog: require('../_locales/uk/messages.json') });
    const load = async () => {
      await page.goto('http://localhost/popup.html');
      await page.waitForFunction(() => !document.getElementById('add-address').disabled);
    };
    const buttons = page.locator('#address-list .edit-address');
    const menu = page.getByRole('menu');
    const order = () => page.locator('.address-group').filter({ hasText: 'Київська область' }).locator('.address-building').allTextContents();
    await load();
    assert.equal(await page.locator('.select-field').evaluateAll(fields => fields.every(field => {
      const arrow = getComputedStyle(field, '::after');
      return arrow.backgroundColor === 'rgb(90, 99, 107)' && arrow.maskImage.includes('keyboard-arrow-down.svg');
    })), true, 'Select arrows retain their grey color');
    await page.locator('#date-picker-toggle').click();
    await page.locator('#calendar-month').click();
    assert.equal(await page.locator('#calendar-month').evaluate(select => getComputedStyle(select.parentElement, '::after').maskImage.includes('keyboard-arrow-up.svg')), true);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#address-list .share-schedule, #address-list .edit-address').evaluateAll(buttons => buttons.every(button => {
      const bounds = button.getBoundingClientRect();
      return bounds.width === 38 && bounds.height === 38 && getComputedStyle(button).backgroundColor === 'rgba(0, 0, 0, 0)';
    })), true, 'Address actions keep their size and have transparent backgrounds');
    assert.equal(await page.locator('.ui-icon').evaluateAll(icons => icons.every(icon =>
      getComputedStyle(icon).backgroundColor === (icon.closest('.delete-confirm-action, .delete-archive') ? 'rgb(179, 38, 30)' : 'rgb(0, 0, 0)'))), true, 'Deletion icons are red; other button icons retain their black color');
    assert.equal(await page.locator('.delete-confirm-action').evaluateAll(buttons => buttons.every(button =>
      getComputedStyle(button).backgroundColor === 'rgb(252, 232, 230)' && getComputedStyle(button).color === 'rgb(179, 38, 30)')), true);
    assert.equal(await page.locator('#open-settings .ui-icon').evaluate(icon => getComputedStyle(icon).opacity), '0.75');
    assert.equal(await page.locator('.address-refresh-icon .ui-icon').first().evaluate(icon => getComputedStyle(icon).opacity), '0.65');
    await page.evaluate(() => {
      window.pendingRefresh = new Promise(resolve => { window.finishRefresh = resolve; });
    });
    await page.locator('.address-refresh').first().click();
    const loading = page.locator('.address-refresh-icon img.icon-loading');
    await loading.waitFor();
    assert.equal(await loading.count(), 1, 'Only the requested address shows loading');
    assert.equal(await loading.getAttribute('src'), 'images/loading.svg');
    await loading.evaluate(image => image.decode());
    const firstFrame = await loading.screenshot();
    await page.waitForTimeout(200);
    assert.notDeepEqual(await loading.screenshot(), firstFrame, 'The embedded SVG animates in Chrome');
    await page.evaluate(() => { window.finishRefresh({ ok: true }); window.pendingRefresh = null; });
    await page.waitForFunction(() => !document.querySelector('.icon-loading'));
    assert.equal(await page.locator('.address-refresh-icon .icon-refresh').count(), 3);
    await buttons.first().click();
    assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Редагувати', 'Перемістити нижче', 'Видалити']);
    assert.deepEqual(await menu.getByRole('menuitem').evaluateAll(items => items.map(item => item.getBoundingClientRect().height)), [40, 40, 40]);
    assert.equal(await menu.evaluate(element => getComputedStyle(element).boxShadow),
      await page.locator('#region').evaluate(element => getComputedStyle(element, '::picker(select)').boxShadow));
    assert.deepEqual(await menu.locator('.ui-icon').evaluateAll(icons => icons.map(icon => ({
      file: getComputedStyle(icon).maskImage.split('/').at(-1).replace(/"\)$/, ''),
      color: getComputedStyle(icon).backgroundColor
    }))), [
      { file: 'edit.svg', color: 'rgb(0, 0, 0)' },
      { file: 'arrow-down.svg', color: 'rgb(0, 0, 0)' },
      { file: 'delete.svg', color: 'rgb(179, 38, 30)' }
    ]);
    assert.equal(await menu.getByRole('menuitem', { name: 'Видалити', exact: true }).evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)');
    await menu.getByRole('menuitem', { name: 'Видалити', exact: true }).hover();
    assert.equal(await buttons.first().evaluate(button => getComputedStyle(button).backgroundColor), 'rgb(235, 235, 236)', 'The menu opener stays highlighted when the pointer moves to a menu item');
    assert.equal(await menu.getByRole('menuitem', { name: 'Видалити', exact: true }).evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(252, 232, 230)');
    assert.equal(await menu.locator('.icon-delete').evaluate(icon => getComputedStyle(icon).backgroundColor), 'rgb(179, 38, 30)');
    assert.equal(await menu.getByRole('menuitem', { name: 'Перемістити вище' }).count(), 0);
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Видалити');
    await page.keyboard.press('Escape');
    assert.equal(await menu.count(), 0);
    assert.equal(await buttons.first().getAttribute('aria-expanded'), 'false');
    await page.evaluate(() => { window.failWrites = true; });
    await buttons.first().click();
    await menu.getByRole('menuitem', { name: 'Перемістити нижче' }).click();
    await page.waitForFunction(() => !document.getElementById('add-address').disabled);
    assert.deepEqual(await order(), [', 1', ', 3']);
    assert.equal(await page.locator('#status').textContent(), 'Не вдалося перемістити адресу. Спробуйте ще раз.');
    await page.evaluate(() => { window.failWrites = false; });
    await buttons.first().click();
    await menu.getByRole('menuitem', { name: 'Перемістити нижче' }).click();
    await page.waitForFunction(() => !document.getElementById('add-address').disabled);
    assert.deepEqual(await order(), [', 3', ', 1']);
    assert.equal(await buttons.nth(1).evaluate(element => element === document.activeElement), true);
    await buttons.nth(1).click();
    assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Редагувати', 'Перемістити вище', 'Видалити']);
    assert.equal(await menu.getByRole('menuitem', { name: 'Перемістити нижче' }).count(), 0);
    await page.keyboard.press('Escape');
    await buttons.last().click();
    assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Редагувати', 'Видалити'], 'A single address in a region has no movement actions');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Видалити');
    await page.keyboard.press('Escape');
    const saved = await page.evaluate(() => previewData);
    assert.deepEqual(saved.scheduleData.addresses.map(item => item.id), ['second', 'other', 'first']);
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('add-address').disabled);
    assert.deepEqual(await order(), [', 3', ', 1']);
    await buttons.first().click();
    await page.locator('#screen-title').click();
    assert.equal(await menu.count(), 0);
    assert.equal(await buttons.first().evaluate(button => getComputedStyle(button).backgroundColor), 'rgba(0, 0, 0, 0)');
    await buttons.first().click();
    await menu.getByRole('menuitem', { name: 'Редагувати', exact: true }).click();
    assert.equal(await page.locator('#house').inputValue(), '3');
    assert.equal(await page.locator('#delete-address').count(), 0);
    await page.locator('#nav-back').click();
    await buttons.first().click();
    await menu.getByRole('menuitem', { name: 'Видалити', exact: true }).click();
    assert.equal(await page.locator('#confirm-delete .ui-icon').evaluate(icon => getComputedStyle(icon).backgroundColor), 'rgb(179, 38, 30)');
    await page.locator('#confirm-delete').hover();
    assert.equal(await page.locator('#confirm-delete .ui-icon').evaluate(icon => getComputedStyle(icon).backgroundColor), 'rgb(255, 255, 255)');
    assert.equal(await page.locator('#delete-view').isVisible(), true);
    assert.equal(await page.locator('#nav-back').getAttribute('aria-label'), 'На головну');
    await page.locator('#nav-back').click();
    assert.equal(await page.locator('#home-view').isVisible(), true);
    assert.equal(await buttons.count(), 3);
    await buttons.first().click();
    await menu.getByRole('menuitem', { name: 'Видалити', exact: true }).click();
    await page.locator('#confirm-delete').click();
    await page.waitForFunction(() => !document.getElementById('home-view').hidden && !document.getElementById('add-address').disabled);
    assert.equal(await buttons.count(), 2);
    await page.evaluate(async () => {
      const address = (await AddressSettings.list())[0];
      await AddressSettings.saveQueue(address, '1.1', { date: DtekSchedule.dateKey(), lines: [[]] });
    });
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('add-address').disabled);
    await page.evaluate(() => { navigator.clipboard.writeText = async text => { window.copiedText = text; }; });
    await page.locator('.share-schedule:not(:disabled)').first().click();
    const editor = page.locator('#share-text');
    const previousTemplate = page.locator('#share-template-previous');
    const nextTemplate = page.locator('#share-template-next');
    assert.equal(await previousTemplate.locator('.icon-keyboard-arrow-left').count(), 1);
    assert.equal(await nextTemplate.locator('.icon-keyboard-arrow-right').count(), 1);
    const copy = page.locator('#copy-shared-schedule');
    const fullText = await editor.inputValue();
    assert.equal(await previousTemplate.isVisible(), false);
    assert.equal(await nextTemplate.isVisible(), true);
    assert.equal(await copy.evaluate(button => getComputedStyle(button).backgroundColor), 'rgba(0, 0, 0, 0)');
    await copy.hover();
    assert.equal(await copy.evaluate(button => getComputedStyle(button).backgroundColor), 'rgb(235, 235, 236)');
    const editedFullText = fullText + '\nУточнення';
    await editor.fill(editedFullText);
    await nextTemplate.click();
    assert.equal(await previousTemplate.isVisible(), true);
    assert.equal(await nextTemplate.isVisible(), false);
    const compactText = await editor.inputValue();
    assert.equal(compactText, await page.evaluate(async () => {
      const address = (await AddressSettings.list())[0];
      return DtekSchedule.toText(address, DtekSites.get(address.region), DtekSchedule.forDate(address, DtekSchedule.dateKey()), { compact: true });
    }));
    await page.waitForFunction(() => document.querySelector('#share-qr svg'));
    const compactQr = await page.locator('#share-qr').innerHTML();
    await copy.click();
    assert.equal(await page.evaluate(() => copiedText), compactText);
    await previousTemplate.click();
    assert.equal(await editor.inputValue(), editedFullText);
    await page.waitForFunction(qr => document.querySelector('#share-qr svg') && document.querySelector('#share-qr').innerHTML !== qr, compactQr);
    await copy.click();
    assert.equal(await page.evaluate(() => copiedText), editedFullText);
    await page.locator('#nav-back').click();
    await page.evaluate(async () => {
      const address = (await AddressSettings.list())[0];
      const extra = await AddressSettings.upsert({ region: address.region, city: address.city,
        street: 'Дуже довга назва вулиці для перевірки скорочення адреси в колонці архіву', house: '777' });
      await AddressSettings.saveQueue(extra, '1.1');
    });
    await page.locator('#open-settings').click();
    await page.locator('#open-archives').click();
    const archiveDelete = page.locator('.delete-archive').first();
    await archiveDelete.waitFor({ state: 'visible' });
    const archiveRow = page.locator('#archive-list .address-card').first();
    assert.equal(await archiveRow.locator('.archive-info .archive-addresses').count(), 1);
    assert.equal(await archiveRow.locator('.archive-heading .address-queue').textContent(), ', черга 1.1');
    assert.equal(await archiveRow.locator('.archive-city-name').evaluate(element =>
      getComputedStyle(element).textOverflow === 'ellipsis' && element.scrollWidth > element.clientWidth), true);
    assert.equal(await archiveRow.locator('.archive-city-name').getAttribute('title'), 'Білгород-Дністровський');
    assert.equal(await archiveRow.locator('.archive-address').count(), 2);
    const longAddress = archiveRow.locator('.archive-address').last();
    assert.equal(await longAddress.evaluate(element => getComputedStyle(element).textOverflow === 'ellipsis' &&
      getComputedStyle(element).whiteSpace === 'nowrap' && element.scrollWidth > element.clientWidth), true);
    assert.match(await longAddress.getAttribute('title'), /Дуже довга назва вулиці/);
    assert.deepEqual(await archiveRow.locator('.archive-counts > span').allTextContents(), ['Днів: 1', 'Записів: 1']);
    assert.equal(await archiveRow.evaluate(row => {
      const stats = getComputedStyle(row.querySelector('.archive-counts'));
      const addresses = getComputedStyle(row.querySelector('.archive-addresses'));
      return stats.gap === addresses.gap && stats.color === addresses.color && stats.lineHeight === addresses.lineHeight;
    }), true);
    assert.equal(await archiveRow.evaluate(row => {
      const size = selector => getComputedStyle(row.querySelector(selector)).fontSize;
      return size('.archive-counts') === size('.archive-info') && size('.archive-address') === size('.archive-info');
    }), true);
    assert.equal(await page.locator('#archive-list').evaluate(element => element.scrollWidth <= element.clientWidth), true);
    assert.deepEqual(await archiveDelete.evaluate(element => ({
      background: getComputedStyle(element).backgroundColor,
      icon: getComputedStyle(element.querySelector('.ui-icon')).backgroundColor
    })), { background: 'rgba(0, 0, 0, 0)', icon: 'rgb(179, 38, 30)' });
    await archiveDelete.hover();
    assert.deepEqual(await archiveDelete.evaluate(element => ({
      background: getComputedStyle(element).backgroundColor,
      icon: getComputedStyle(element.querySelector('.ui-icon')).backgroundColor
    })), { background: 'rgb(252, 232, 230)', icon: 'rgb(179, 38, 30)' });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
