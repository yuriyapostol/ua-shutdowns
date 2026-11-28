const { fixtureState } = require('./storage-fixture.cjs');
const { i18nFixtureSource } = require('./i18n-fixture.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

async function popup({ url = 'https://www.dtek-krem.com.ua/ua/shutdowns', unavailable = false, uiLocale = 'uk', interfaceLanguage, failLanguageSave = false, house = '17', pageFields = null, draft = null, navigationError = false } = {}) {
  class Element {
    constructor() { this.children = []; this.value = ''; this.dataset = {}; this.hidden = false; this.events = new Map(); this.attributes = new Map(); this.style = {}; this.scrollHeight = 200; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    getBoundingClientRect() { return { top: 100, bottom: 124, left: 100, right: 300, width: 200, height: 200 }; }
    addEventListener(type, fn) { this.events.set(type, fn); }
    dispatch(type) { return this.events.get(type)?.({ target: this, currentTarget: this, preventDefault() {} }); }
    focus() {}
  }
  const elements = new Map();
  const document = {
    documentElement: { clientWidth: 420, clientHeight: 600 },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    addEventListener() {},
    createElement: () => new Element(),
    querySelectorAll: () => []
  };
  const date = '2026-11-19';
  const data = { interfaceLanguage, scheduleData: fixtureState([{ id: 'fixture', region: 'krem', city: 'Обухів', street: 'Миру', house, queue: '5.2', schedules: { [date]: { date, lines: [[[60, 120]]], queue: '5.2' } } }]) };
  const calls = [];
  const previews = [];
  const navigation = [];
  const session = draft ? { 'address-add-draft': structuredClone(draft) } : {};
  let closed = false;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const chrome = {
    storage: {
      local: { async get(key) { if (key !== 'interfaceLanguage') calls.push('read'); return structuredClone(data); },
        async set(value) {
          if (failLanguageSave && 'interfaceLanguage' in value) throw new Error('Storage unavailable');
          Object.assign(data, structuredClone(value));
        } },
      session: {
        async get() { return structuredClone(session); },
        async set(value) { Object.assign(session, structuredClone(value)); },
        async remove(key) { delete session[key]; }
      },
      onChanged: { addListener() {} }
    },
    runtime: { async sendMessage(message) {
      navigation.push(structuredClone(message));
      return navigationError ? { ok: false } : { ok: true, tabId: 7 };
    } },
    tabs: {
      async query() { return [{ id: 7, url }]; },
      async sendMessage(id, message, options) {
        if (message.type === 'read-address-page') return pageFields ? { ok: true, fields: structuredClone(pageFields) } : { ok: false };
        if (message.type === 'preview-address-draft') { previews.push(structuredClone(message.fields)); return { ok: true }; }
        calls.push('refresh');
        assert.equal(id, 7);
        assert.equal(message.type, 'refresh-address-schedule');
        assert.equal(options.frameId, 0);
        if (unavailable) throw new Error('Receiving end does not exist');
        await pending;
        Object.values(data.scheduleData.archives)[0].days[date][0].lines = [[[180, 810]]];
        return { ok: true };
      }
    }
  };
  const source = ['dtek-sites.js', 'dtek-schedule.js', 'address-identity.js', 'address-settings.js', 'address-navigation.js', 'address-setup.js', 'popup.js']
    .map(file => readFileSync(require.resolve('../' + file), 'utf8')).join('\n');
  vm.runInNewContext(i18nFixtureSource(uiLocale) + '\n' + source, { chrome, document, URL, Intl, window: { close() { closed = true; } }, setTimeout, clearTimeout, crypto: require('node:crypto').webcrypto,
    Date: class extends Date { static now() { return Date.UTC(2026, 10, 19, 12); } } });
  const drain = async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); };
  await drain();
  return { calls, previews, navigation, session, get closed() { return closed; }, release, drain, elements, data, document, chrome };
}

function renderedText(p) {
  const visit = element => [element.textContent || '', ...element.children.map(visit)].join(' ');
  return visit(p.elements.get('address-list'));
}

test('opening the popup waits for the visible table to be saved before displaying intervals', async () => {
  const p = await popup();
  assert.deepEqual(p.calls, ['refresh']);
  p.release();
  await p.drain();
  assert.match(renderedText(p), /03:00 – 13:30/);
  assert.doesNotMatch(renderedText(p), /01:00 – 02:00/);
});

test('the archive remains available when the active tab has no content script', async () => {
  const p = await popup({ unavailable: true });
  assert.match(renderedText(p), /01:00 – 02:00/);
});

test('opening on another page shows the archive without requesting a refresh', async () => {
  for (const url of ['https://example.com/', 'https://www.dtek-krem.com.ua/other-page']) {
    const p = await popup({ url });
    assert.equal(p.calls.includes('refresh'), false);
    assert.match(renderedText(p), /01:00 – 02:00/);
  }
});

test('settings language applies immediately, keeps settings open and is restored on reopening', async () => {
  const p = await popup({ url: 'https://example.com/' });
  const select = p.elements.get('interface-language');
  assert.deepEqual(select.children.map(option => [option.value, option.textContent]),
    [['de', 'Deutsch'], ['en', 'English'], ['es', 'Español'], ['fr', 'Français'],
      ['it', 'Italiano'], ['pl', 'Polski'], ['uk', 'Українська']]);
  assert.equal(select.value, 'system');
  select.value = 'en';
  await select.dispatch('change');
  assert.equal(p.data.interfaceLanguage, 'en');
  assert.equal(p.document.documentElement.lang, 'en');
  assert.equal(p.elements.get('settings-view').hidden, false);
  assert.equal(p.elements.get('screen-title').textContent, 'Settings');
  assert.equal(p.elements.get('schedule-date').placeholder, 'MM/DD/YYYY');
  assert.equal(p.elements.get('calendar-month').children[0].textContent, 'January');
  const reopened = await popup({ url: 'https://example.com/', interfaceLanguage: p.data.interfaceLanguage });
  assert.equal(reopened.elements.get('interface-language').value, 'en');
  assert.equal(reopened.document.documentElement.lang, 'en');
  select.value = 'system';
  await select.dispatch('change');
  assert.equal(p.document.documentElement.lang, 'uk');
  assert.equal(p.elements.get('schedule-date').placeholder, 'ДД.ММ.РРРР');
  assert.equal(p.elements.get('calendar-month').children[0].textContent, 'січень');
});

test('language save failure restores selector and leaves the displayed language intact', async () => {
  const p = await popup({ url: 'https://example.com/', failLanguageSave: true });
  const select = p.elements.get('interface-language');
  select.value = 'en';
  await select.dispatch('change');
  assert.equal(select.value, 'system');
  assert.equal(p.document.documentElement.lang, 'uk');
  assert.equal(p.elements.get('status').dataset.error, 'true');
});


test('calendar renders all days, switches months and selects leap day in both interface languages', async () => {
  for (const [language, label] of [['uk', 'листопад'], ['en', 'November']]) {
    const p = await popup({ url: 'https://example.com/', interfaceLanguage: language });
    const el = id => p.elements.get(id);
    const days = () => el('calendar-grid').children.flatMap(row => row.children).flatMap(cell => cell.children).filter(child => child.dataset.date);
    await el('date-other').dispatch('click');
    assert.equal(el('date-calendar').hidden, false);
    assert.match(el('calendar-grid').getAttribute('aria-label'), new RegExp(label));
    assert.equal(days().length, 30);
    assert.equal(days()[0].dataset.date, '2026-11-01');
    assert.equal(days().at(-1).dataset.date, '2026-11-30');
    await el('calendar-next').dispatch('click');
    assert.equal(days().length, 31);
    assert.equal(days()[0].dataset.date, '2026-12-01');
    el('calendar-year').value = '2024';
    el('calendar-month').value = '2';
    await el('calendar-month').dispatch('change');
    assert.equal(days().length, 29);
    await days().at(-1).dispatch('click');
    assert.equal(el('date-calendar').hidden, true);
    assert.equal(el('schedule-date').value, language === 'uk' ? '29.02.2024' : '02/29/2024');
    const select = el('interface-language');
    select.value = language === 'uk' ? 'en' : 'uk';
    await select.dispatch('change');
    await el('nav-back').dispatch('click');
    await el('date-other').dispatch('click');
    assert.equal(days().length, 29);
    assert.match(el('calendar-grid').getAttribute('aria-label'), language === 'uk' ? /February/ : /лютий/);
  }
});


function editFixture(p) {
  const visit = element => [element, ...element.children.flatMap(visit)];
  const edit = visit(p.elements.get('address-list')).find(element => element.className === 'edit-address');
  return edit.dispatch('click');
}

test('formatting edits save directly; type changes ask, allow cancellation and preserve the draft', async () => {
  for (const language of ['uk', 'en']) {
    const p = await popup({ url: 'https://example.com/', interfaceLanguage: language });
    const el = id => p.elements.get(id);
    editFixture(p);
    el('city').value = 'м. Обухів'; el('street').value = 'вул.Миру';
    await el('address-form').dispatch('submit'); await p.drain();
    assert.equal(el('home-view').hidden, false);
    assert.equal(p.data.scheduleData.addresses[0].id, 'fixture');
    editFixture(p);
    el('street').value = 'пров. Миру';
    const before = JSON.stringify(p.data);
    await el('address-form').dispatch('submit');
    assert.equal(el('identity-confirm-view').hidden, false);
    assert.match(el('identity-before').textContent, /вул.Миру/);
    assert.match(el('identity-after').textContent, /пров. Миру/);
    assert.equal(JSON.stringify(p.data), before);
    await el('nav-back').dispatch('click');
    assert.equal(el('form-view').hidden, false); assert.equal(el('street').value, 'пров. Миру');
    await el('confirm-address-replacement').dispatch('click'); await p.drain();
    assert.equal(JSON.stringify(p.data), before, 'Hidden confirmation cannot save a cancelled draft');
    await el('address-form').dispatch('submit');
    await el('confirm-address-correction').dispatch('click'); await p.drain();
    assert.equal(el('home-view').hidden, false);
    assert.equal(p.data.scheduleData.addresses[0].id, 'fixture');
    assert.ok(p.data.scheduleData.histories.fixture['2026-11-19']);
  }
});

test('a changed building letter requires a decision; different place gets a new ID and retains archives', async () => {
  const p = await popup({ url: 'https://example.com/' }); const el = id => p.elements.get(id);
  editFixture(p); el('house').value = '17А';
  await el('address-form').dispatch('submit');
  assert.equal(el('identity-confirm-view').hidden, false);
  assert.equal(p.data.scheduleData.addresses[0].house, '17');
  await el('confirm-address-replacement').dispatch('click');
  await el('confirm-address-replacement').dispatch('click'); await p.drain();
  assert.equal(el('home-view').hidden, false);
  assert.notEqual(p.data.scheduleData.addresses[0].id, 'fixture');
  assert.equal(p.data.scheduleData.addresses[0].house, '17А');
  assert.equal(p.data.scheduleData.histories.fixture, undefined);
  assert.equal(Object.keys(p.data.scheduleData.archives).length, 1);
});

test('save failures retain the confirmation for retry and stale confirmations never overwrite changes', async () => {
  const p = await popup({ url: 'https://example.com/' }); const el = id => p.elements.get(id);
  editFixture(p); el('house').value = '18';
  await el('address-form').dispatch('submit');
  const before = JSON.stringify(p.data);
  const write = p.chrome.storage.local.set;
  p.chrome.storage.local.set = async () => { throw Error('Storage unavailable'); };
  await el('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(el('identity-confirm-view').hidden, false);
  assert.equal(el('status').dataset.error, 'true');
  assert.equal(JSON.stringify(p.data), before);
  p.chrome.storage.local.set = write;
  p.data.scheduleData.addresses[0].revision++;
  p.data.scheduleData.addresses[0].house = '19';
  const updated = JSON.stringify(p.data);
  await el('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(el('identity-confirm-view').hidden, false);
  assert.equal(JSON.stringify(p.data), updated);
});

test('a building case edit retains the graph without showing the unverified-group warning', async () => {
  const p = await popup({ url: 'https://example.com/', house: '17 А' }); const el = id => p.elements.get(id);
  editFixture(p); el('house').value = '17 а';
  await el('address-form').dispatch('submit'); await p.drain();
  assert.equal(el('home-view').hidden, false);
  assert.equal(p.data.scheduleData.addresses[0].house, '17 а');
  assert.equal(p.data.scheduleData.addresses[0].queueVerified, true);
  assert.equal(p.data.scheduleData.addresses[0].queue, '5.2');
  assert.match(renderedText(p), /01:00 – 02:00/);
  assert.doesNotMatch(renderedText(p), /ще не підтверджена/);
});

test('archive cards group schedules, count days and versions, and require confirmation before deletion', async () => {
  for (const language of ['uk', 'en']) {
    const p = await popup({ url: 'https://example.com/', interfaceLanguage: language }); const el = id => p.elements.get(id);
    const archive = Object.values(p.data.scheduleData.archives)[0];
    archive.days['2026-11-19'].push({ ...archive.days['2026-11-19'][0], id: 'another-version', lines: [[]] });
    archive.days['2026-11-18'] = [{ ...archive.days['2026-11-19'][0], date: '2026-11-18', id: 'another-day' }];
    await el('open-settings').dispatch('click');
    assert.equal(Number(el('archive-retention-days').value), 365);
    await el('open-archives').dispatch('click'); await p.drain();
    const section = el('archive-list').children[0];
    assert.equal(section.className, 'address-group');
    const row = section.children[1];
    const visit = node => [node.textContent || '', ...node.children.map(visit)].join(' ');
    assert.match(visit(row), /Обухів/);
    assert.match(visit(row), language === 'uk' ? /Днів: 2 \(записів: 3\)/ : /Days: 2 \(records: 3\)/);
    assert.doesNotMatch(visit(row), /Миру|17|01:00/);
    const button = row.children[2].children[0];
    assert.equal(button.children.length, 1);
    assert.equal(button.children[0].src, 'images/delete.svg');
    const before = JSON.stringify(p.data);
    await button.dispatch('click');
    assert.equal(el('archive-delete-view').hidden, false);
    assert.equal(JSON.stringify(p.data), before);
    await el('nav-back').dispatch('click'); await p.drain();
    assert.equal(el('archives-view').hidden, false);
    assert.equal(JSON.stringify(p.data), before);
    await el('archive-list').children[0].children[1].children[2].children[0].dispatch('click');
    await el('confirm-archive-delete').dispatch('click'); await p.drain();
    assert.equal(Object.keys(p.data.scheduleData.archives).length, 0);
    assert.equal(el('archives-view').hidden, false);
  }
});

test('retention changes validate input, save without toggling popup closing, and survive reopening', async () => {
  const p = await popup({ url: 'https://example.com/' }); const el = id => p.elements.get(id);
  await el('open-settings').dispatch('click');
  p.data.autoClosePopups = true;
  const input = el('archive-retention-days');
  for (const value of ['', '0', '-1', '1.5', 'invalid']) {
    input.value = value;
    await input.dispatch('change');
    assert.equal(input.getAttribute('aria-invalid'), 'true');
    assert.equal(p.data.archiveRetentionDays, undefined);
  }
  input.value = '1';
  await input.dispatch('change'); await p.drain();
  assert.equal(input.getAttribute('aria-invalid'), null);
  assert.equal(p.data.archiveRetentionDays, 1);
  assert.equal(p.data.autoClosePopups, true);
  assert.equal(Object.keys(p.data.scheduleData.archives).length, 1);
  await el('nav-back').dispatch('click');
  await el('open-settings').dispatch('click');
  assert.equal(Number(input.value), 1);
});

const pageAddress = { region: 'krem', city: 'м. Обухів', street: 'вул. Садова', house: '23' };

test('new address form is prefilled from the active page and previews it without saving', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  for (const [key, value] of Object.entries(pageAddress)) assert.equal(p.elements.get(key).value, value);
  assert.equal(p.elements.get('address-site-offer').hidden, true);
  assert.deepEqual(p.previews.at(-1), pageAddress);
  assert.equal(p.data.scheduleData.addresses.length, 1);
  assert.deepEqual(p.session['address-add-draft'].fields, pageAddress);
});

test('editing a saved address ignores the active page and does not send previews', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress });
  const section = p.elements.get('address-list').children[0];
  const row = section.children[1];
  await row.children[2].children[1].dispatch('click');
  await p.drain();
  assert.equal(p.elements.get('house').value, '17');
  assert.equal(p.elements.get('street').value, 'Миру');
  assert.deepEqual(p.previews, []);
  assert.equal(p.session['address-add-draft'], undefined);
});

test('selecting a different region offers navigation but does not navigate before confirmation', async () => {
  const p = await popup({ url: 'https://example.com/' });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  p.elements.get('region').value = 'oem';
  await p.elements.get('region').dispatch('change');
  await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
  assert.equal(p.elements.get('address-site-offer').hidden, false);
  assert.match(p.elements.get('address-site-message').textContent, /Одеська/);
  assert.equal(p.navigation.length, 0);
  await p.elements.get('open-address-site').dispatch('click'); await p.drain();
  assert.equal(p.navigation[0].type, 'open-address-setup');
  assert.equal(p.navigation[0].fields.region, 'oem');
});

test('returning from regional navigation restores the draft without importing another site address', async () => {
  const fields = { ...pageAddress, house: '' };
  const p = await popup({ pageFields: { ...pageAddress, house: '99' }, draft: { fields, resume: true, tabId: 7 } });
  await p.drain();
  assert.equal(p.elements.get('form-view').hidden, false);
  assert.equal(p.elements.get('house').value, '');
  assert.equal(p.elements.get('street').value, fields.street);
  assert.equal(p.calls.includes('refresh'), false);
});

test('saving a new address starts schedule retrieval and closes the form', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.data.scheduleData.addresses.length, 2);
  assert.equal(p.navigation.at(-1).type, 'open-address');
  assert.equal(p.navigation.at(-1).addressId, p.data.scheduleData.addresses[1].id);
  assert.equal(p.closed, true);
  assert.equal(p.session['address-add-draft'], undefined);
});

test('a navigation failure leaves the saved address available and explains how to retry', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress, navigationError: true });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.data.scheduleData.addresses.length, 2);
  assert.equal(p.closed, false);
  assert.equal(p.elements.get('home-view').hidden, false);
  assert.match(p.elements.get('status').textContent, /Адресу збережено/);
});

test('a late page snapshot never replaces address text the user has already entered', async () => {
  const p = await popup({ unavailable: true });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  p.chrome.tabs.sendMessage = async () => pending;
  await p.elements.get('add-address').dispatch('click');
  p.elements.get('region').value = 'oem'; await p.elements.get('region').dispatch('change');
  p.elements.get('city').value = 'Одеса'; await p.elements.get('city').dispatch('input');
  release({ ok: true, fields: pageAddress }); await p.drain();
  assert.equal(p.elements.get('region').value, 'oem');
  assert.equal(p.elements.get('city').value, 'Одеса');
  await p.elements.get('nav-back').dispatch('click'); await p.drain();
  assert.equal(p.session['address-add-draft'], undefined);
});
