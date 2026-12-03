const { fixtureState } = require('./storage-fixture.cjs');
const { i18nFixtureSource } = require('./i18n-fixture.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

async function popup({ popupOfferDismissedAt, tabStatus = 'complete', pendingUrl, modalOpen = false, url = 'https://www.dtek-krem.com.ua/ua/shutdowns', unavailable = false, uiLocale = 'uk', interfaceLanguage, failLanguageSave = false, house = '17', pageFields = null, draft = null, navigationError = false, captureResult = true, returnToList = false, popupOffer = false, observedAt, autoRefreshMinutes, scheduleLines = [[[60, 120]]], lookupField = null, previewResult = null } = {}) {
  class Element {
    constructor() { this.children = []; this.value = ''; this.dataset = {}; this.hidden = false; this.events = new Map(); this.attributes = new Map(); this.style = {}; this.scrollHeight = 200; }
    insertBefore(child, before) { this.children = this.children.filter(item => item !== child); const index = this.children.indexOf(before); this.children.splice(index < 0 ? this.children.length : index, 0, child); }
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
  const data = { interfaceLanguage, scheduleData: fixtureState([{ id: 'fixture', region: 'krem', city: 'Обухів', street: 'Миру', house, queue: '5.2', schedules: { [date]: { date, lines: scheduleLines, queue: '5.2' } } }]) };
  if (lookupField) data.addressLookupResults = { fixture: { revision: 1, field: lookupField, checkedAt: Date.UTC(2026, 10, 19, 12) } };
  if (observedAt !== undefined) Object.values(data.scheduleData.archives)[0].days[date][0].observedAt = observedAt;
  data.popupOfferPending = popupOffer;
  if (popupOfferDismissedAt !== undefined) data.popupOfferDismissedAt = popupOfferDismissedAt;
  if (autoRefreshMinutes !== undefined) data.autoRefreshMinutes = autoRefreshMinutes;
  const calls = [];
  const previews = [];
  const navigation = [];
  const session = draft ? { 'address-add-draft': structuredClone(draft) } : {};
  if (returnToList) session.addressListAfterAdd = 7;
  let closed = false;
  let activated;
  let storageChanged;
  let messageListener;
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
      onChanged: { addListener(fn) { storageChanged = fn; } }
    },
    runtime: { onMessage: { addListener(fn) { messageListener = fn; } }, async sendMessage(message) {
      navigation.push(structuredClone(message));
      if (navigationError) return { ok: false };
      if (message.type === 'capture-new-address') return { ok: true, captured: captureResult };
      return { ok: true, tabId: 7 };
    } },
    tabs: {
      onActivated: { addListener(fn) { activated = fn; } },
      async query() { return [{ id: 7, url, status: tabStatus, pendingUrl }]; },
      async sendMessage(id, message, options) {
        if (message.type === 'read-popup-state') return { ok: true, open: modalOpen };
        if (message.type === 'close-site-popup') { modalOpen = false; return { ok: true, open: false }; }
        if (message.type === 'read-address-page') return pageFields ? { ok: true, pageToken: 'test-document', fields: structuredClone(pageFields) } : { ok: false };
        if (message.type === 'preview-address-draft') { previews.push(structuredClone(message.fields)); if (previewResult?.ok !== false) pageFields = structuredClone(message.fields); return previewResult || { ok: true }; }
        calls.push('refresh');
        assert.equal(id, 7);
        assert.equal(message.type, 'refresh-address-schedule');
        assert.equal(options.frameId, 0);
        if (unavailable) throw new Error('Receiving end does not exist');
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
  return { calls, previews, navigation, session, modal(value) { modalOpen = value; messageListener({ type: 'refresh-popup-notice' }, {}, () => {}); }, activatePage(value) { pageFields = value; activated?.(); }, storageChanged: (...args) => storageChanged(...args), get closed() { return closed; }, drain, elements, data, document, chrome };
}

function renderedText(p) {
  const visit = element => [element.textContent || '', ...element.children.map(visit)].join(' ');
  return visit(p.elements.get('address-list'));
}

test('opening the popup on a DTEK page preserves saved intervals and their update time', async () => {
  const observedAt = Date.UTC(2026, 10, 19, 10);
  for (const autoRefreshMinutes of [0, 60]) {
    for (let opening = 0; opening < 2; opening++) {
      const p = await popup({ observedAt, autoRefreshMinutes });
      assert.equal(p.calls.includes('refresh'), false);
      assert.match(renderedText(p), /01:00 – 02:00/);
      assert.doesNotMatch(renderedText(p), /03:00 – 13:30/);
      const saved = Object.values(p.data.scheduleData.archives)[0].days['2026-11-19'][0];
      assert.equal(saved.observedAt, observedAt);
      const timestamp = addressCards(p)[0].children[0].children[2].children[0].children[1];
      assert.equal(timestamp.dateTime, new Date(observedAt).toISOString());
    }
  }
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
    [['cs', 'Čeština'], ['de', 'Deutsch'], ['en', 'English'], ['es', 'Español'], ['fr', 'Français'],
      ['it', 'Italiano'], ['nl', 'Nederlands'], ['pl', 'Polski'], ['ro', 'Română'],
      ['sk', 'Slovenčina'], ['uk', 'Українська']]);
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

test('opening the new address form reads the active page without changing it', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  for (const [key, value] of Object.entries(pageAddress)) assert.equal(p.elements.get(key).value, value);
  assert.equal(p.elements.get('address-site-offer').hidden, true);
  assert.deepEqual(p.previews, []);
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
  assert.equal(p.elements.get('address-site-offer').hidden, true);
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

test('saving a prefilled address reads its schedule without previewing or navigating', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.data.scheduleData.addresses.length, 2);
  assert.deepEqual(p.previews, []);
  assert.equal(p.navigation.at(-1).type, 'capture-new-address');
  assert.equal(p.navigation.at(-1).pageToken, 'test-document');
  assert.equal(p.navigation.at(-1).addressId, p.data.scheduleData.addresses[1].id);
  assert.equal(p.closed, false);
  assert.equal(p.elements.get('home-view').hidden, false);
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

test('saving during a pending input debounce finishes the preview and keeps the address list open', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  p.elements.get('house').value = '24';
  await p.elements.get('house').dispatch('input');
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.previews.length, 1);
  assert.equal(p.previews[0].house, '24');
  assert.equal(p.navigation.length, 1);
  assert.equal(p.navigation[0].type, 'capture-new-address');
  assert.equal(p.closed, false);
  assert.equal(p.elements.get('home-view').hidden, false);
});

test('capture mismatch falls back to navigation rather than storing another address schedule', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress, captureResult: false });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.deepEqual(p.navigation.map(message => message.type), ['capture-new-address', 'open-address']);
});

test('saving a restored draft with canonical site labels does not replay address selection', async () => {
  const fields = { region: 'krem', city: 'Обухів', street: 'Садова', house: '23' };
  const p = await popup({ pageFields: pageAddress, draft: { fields, resume: true, tabId: 7 } });
  await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.deepEqual(p.previews, []);
  assert.deepEqual(p.navigation.map(message => message.type), ['capture-new-address']);
  assert.equal(p.closed, false);
  assert.equal(p.elements.get('home-view').hidden, false);
});

function noticeMutations(p) {
  const writes = [];
  for (const [id, property] of [['address-site-offer', 'hidden'], ['address-site-message', 'textContent'], ['open-address-site', 'hidden']]) {
    const element = p.elements.get(id);
    let value = element[property];
    Object.defineProperty(element, property, { get: () => value, set(next) { writes.push([id, property, next]); value = next; } });
  }
  return writes;
}

test('unchanged blur/change events do not hide the notice or repeat website requests', async () => {
  const p = await popup({ url: 'https://example.com/', draft: { fields: { region: 'oem', city: '', street: '', house: '' }, resume: true } });
  await p.drain();
  assert.equal(p.elements.get('address-site-offer').hidden, false);
  const writes = noticeMutations(p);
  const requests = [];
  const original = p.chrome.tabs.sendMessage;
  p.chrome.tabs.sendMessage = async (...args) => { requests.push(args[1].type); return original(...args); };
  for (const id of ['region', 'city', 'street', 'house']) {
    await p.elements.get(id).dispatch('change');
    await p.elements.get(id).dispatch('focus');
  }
  await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
  assert.deepEqual(requests, []);
  assert.deepEqual(writes, []);
  assert.equal(p.elements.get('address-site-offer').hidden, false);
});

test('typing while the regional website invitation stays the same does not redraw it', async () => {
  const p = await popup({ url: 'https://example.com/', draft: { fields: { region: 'oem', city: '', street: '', house: '' }, resume: true } });
  await p.drain();
  const writes = noticeMutations(p);
  p.elements.get('city').value = 'Одеса';
  await p.elements.get('city').dispatch('input');
  assert.deepEqual(writes, []);
  await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
  assert.deepEqual(writes, []);
  assert.equal(p.session['address-add-draft'].fields.city, 'Одеса');
});

test('the same lookup error stays visible during another lookup and on field blur', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  let previews = 0;
  p.chrome.tabs.sendMessage = async (_id, message) => {
    if (message.type === 'read-address-page') return { ok: true, pageToken: 'test-document', fields: pageAddress };
    previews++;
    return { ok: false, notFound: true };
  };
  p.elements.get('house').value = '42'; await p.elements.get('house').dispatch('input');
  await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
  assert.equal(p.elements.get('address-site-offer').hidden, false);
  const writes = noticeMutations(p);
  await p.elements.get('house').dispatch('change');
  p.elements.get('house').value = '43'; await p.elements.get('house').dispatch('input');
  await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
  assert.equal(previews, 2);
  assert.deepEqual(writes, []);
});

function addressCards(p) {
  return p.elements.get('address-list').children.flatMap(section => section.children.filter(row => row.className === 'address-card'));
}

test('the address shown on the active DTEK page is marked using its full address', async () => {
  const p = await popup({ unavailable: true, pageFields: { region: 'krem', city: 'м. Обухів', street: 'вул. Миру', house: '17' } });
  const [row] = addressCards(p);
  assert.equal(row.dataset.current, 'true');
  assert.equal(row.getAttribute('aria-current'), 'location');
  p.activatePage({ region: 'krem', city: 'м. Обухів', street: 'вул. Миру', house: '18' }); await p.drain();
  assert.equal(row.dataset.current, 'false');
  assert.equal(row.getAttribute('aria-current'), null);
  p.activatePage(null); await p.drain();
  assert.equal(row.dataset.current, 'false');
});

test('a newly captured address remains visible and is highlighted in the list', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  const rows = addressCards(p);
  assert.equal(p.closed, false);
  assert.equal(p.elements.get('home-view').hidden, false);
  assert.deepEqual(rows.map(row => row.dataset.current), ['false', 'true']);
  assert.equal(rows[1].getAttribute('aria-current'), 'location');
});

test('fallback navigation after adding an address requests returning to the list', async () => {
  const p = await popup({ unavailable: true, pageFields: pageAddress, captureResult: false });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.navigation.at(-1).type, 'open-address');
  assert.equal(p.navigation.at(-1).showAddresses, true);
  assert.equal(p.closed, false);
});

test('returning after new-address navigation shows the list before a pending popup-closing offer', async () => {
  const p = await popup({ unavailable: true, returnToList: true, popupOffer: true });
  assert.equal(p.elements.get('home-view').hidden, false);
  assert.equal(p.elements.get('popup-offer-view').hidden, true);
  assert.equal(p.session.addressListAfterAdd, undefined);
  assert.equal(p.data.popupOfferPending, true);
});

test('address text is not clickable and the refresh timestamp performs the previous address action', async () => {
  const observedAt = Date.UTC(2026, 10, 19, 9, 7);
  const p = await popup({ unavailable: true, observedAt });
  const row = addressCards(p)[0], info = row.children[0];
  const refresh = info.children[2].children[0];
  assert.equal(info.className, 'address-info');
  assert.equal(info.events.has('click'), false);
  await info.dispatch('click');
  assert.equal(p.navigation.length, 0);
  assert.equal(refresh.className, 'address-refresh');
  assert.equal(refresh.children[0].children[0].src, 'images/refresh.svg');
  assert.equal(refresh.children[1].dateTime, new Date(observedAt).toISOString());
  assert.equal(refresh.children[1].textContent, new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' }).format(new Date(observedAt)));
  assert.match(refresh.title, /Оновлено:/);
  await refresh.dispatch('click'); await p.drain();
  assert.equal(p.navigation.length, 1);
  assert.equal(p.navigation[0].type, 'open-address');
  assert.equal(p.navigation[0].addressId, 'fixture');
  assert.equal(p.closed, false);
  assert.equal(p.elements.get('home-view').hidden, false);
  assert.equal(p.elements.get('status').textContent, '');

  const saved = Object.values(p.data.scheduleData.archives)[0].days['2026-11-19'][0];
  saved.lines = [[[180, 810]]];
  saved.observedAt = observedAt + 60000;
  p.storageChanged({ scheduleData: { newValue: structuredClone(p.data.scheduleData) } }, 'local');
  await p.drain();
  assert.match(renderedText(p), /03:00 – 13:30/);
  const timestamp = addressCards(p)[0].children[0].children[2].children[0].children[1];
  assert.equal(timestamp.dateTime, new Date(saved.observedAt).toISOString());
  assert.equal(p.closed, false);
});

test('queue records without a retrieval timestamp keep an available refresh action', async () => {
  const p = await popup({ unavailable: true });
  const refresh = addressCards(p)[0].children[0].children[2].children[0];
  assert.equal(refresh.children[1].textContent, 'Не оновлювалось');
  assert.equal(refresh.children[1].dateTime, undefined);
  assert.equal(refresh.title, 'Не оновлювалось');
  assert.equal(refresh.events.has('click'), true);
});

test('the queue follows the city in lowercase while refresh stays below the street', async () => {
  for (const [language, queueLabel] of [['uk', ', черга 5.2'], ['en', ', group 5.2']]) {
    const p = await popup({ unavailable: true, uiLocale: language });
    const info = addressCards(p)[0].children[0];
    assert.equal(info.children[0].className, 'address-city');
    assert.equal(info.children[0].children[0].textContent, 'Обухів');
    assert.equal(info.children[0].children[1].className, 'address-queue');
    assert.equal(info.children[0].children[1].textContent, queueLabel);
    assert.equal(info.children[0].title, undefined);
    assert.equal(info.children[1].children[0].textContent, 'Миру');
    assert.equal(info.children[1].children[1].textContent, ', 17');
    assert.equal(info.children[1].title, undefined);
    assert.equal(info.children[2].children.length, 1);
    assert.equal(info.children[2].children[0].className, 'address-refresh');
  }
});

test('the refresh timestamp stays the latest known update when another day is selected', async () => {
  const observedAt = Date.UTC(2026, 10, 19, 9, 7);
  const p = await popup({ unavailable: true, observedAt });
  const timestamp = () => addressCards(p)[0].children[0].children[2].children[0].children[1];
  const label = timestamp().textContent;
  await p.elements.get('date-previous').dispatch('click'); await p.drain();
  assert.equal(timestamp().textContent, label);
  assert.equal(timestamp().dateTime, new Date(observedAt).toISOString());
  await p.elements.get('date-tomorrow').dispatch('click'); await p.drain();
  assert.equal(timestamp().textContent, label);
});

test('outage intervals contain only their time ranges', async () => {
  const p = await popup({ unavailable: true, scheduleLines: [[[60, 120], [240, 300]]] });
  const intervals = addressCards(p)[0].children[1].children.filter(element => element.className === 'outage-interval');
  assert.deepEqual(intervals.map(interval => interval.textContent), ['01:00 – 02:00', '04:00 – 05:00']);
  assert.ok(intervals.every(interval => interval.children.length === 0));
});

test('automatic refresh starts enabled at 60 minutes and validates changes', async () => {
  const p = await popup({ unavailable: true });
  const checkbox = p.elements.get('auto-refresh-enabled');
  const interval = p.elements.get('auto-refresh-minutes');
  const panel = p.elements.get('auto-refresh-settings');
  assert.equal(checkbox.checked, true);
  assert.equal(panel.hidden, false);
  assert.equal(interval.value, 60);
  interval.value = '30'; await interval.dispatch('change');
  assert.equal(p.data.autoRefreshMinutes, 30);
  interval.value = '1.5'; await interval.dispatch('change');
  assert.equal(p.data.autoRefreshMinutes, 30);
  assert.equal(interval.getAttribute('aria-invalid'), 'true');
  checkbox.checked = false; await checkbox.dispatch('change');
  assert.equal(p.data.autoRefreshMinutes, 0);
  assert.equal(panel.hidden, true);
});

test('an explicitly disabled automatic refresh stays disabled and reenables at 60 minutes', async () => {
  const p = await popup({ unavailable: true, autoRefreshMinutes: 0 });
  const checkbox = p.elements.get('auto-refresh-enabled');
  assert.equal(checkbox.checked, false);
  assert.equal(p.elements.get('auto-refresh-settings').hidden, true);
  assert.equal(p.elements.get('auto-refresh-minutes').value, 60);
  checkbox.checked = true; await checkbox.dispatch('change');
  assert.equal(p.data.autoRefreshMinutes, 60);
});


test('a delayed DTEK popup shows an inline offer without interrupting address entry', async () => {
  const p = await popup({ pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  p.elements.get('house').value = '42';
  p.modal(true); await p.drain();
  assert.equal(p.elements.get('popup-notice').hidden, false);
  assert.equal(p.elements.get('form-view').hidden, false);
  assert.equal(p.elements.get('house').value, '42');
  assert.equal(p.elements.get('popup-offer-view').hidden, true);
  await p.elements.get('close-site-popup').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('popup-notice').hidden, true);
  assert.equal(p.data.autoClosePopups, undefined);
  p.modal(true); await p.drain();
  assert.equal(p.elements.get('popup-notice').hidden, false);
  p.modal(false); await p.drain();
  assert.equal(p.elements.get('popup-notice').hidden, true);
});

test('the inline offer saves automatic popup closing and updates settings', async () => {
  const p = await popup({ modalOpen: true });
  assert.equal(p.elements.get('popup-notice').hidden, false);
  const checkbox = p.elements.get('popup-notice-auto-close');
  checkbox.checked = true;
  await checkbox.dispatch('change'); await p.drain();
  assert.equal(p.data.autoClosePopups, true);
  assert.equal(p.elements.get('auto-close-popups').checked, true);
});


test('reopening the address form while its DTEK site loads keeps the opening offer hidden', async () => {
  for (const loading of [
    { url: 'https://www.dtek-krem.com.ua/ua/shutdowns', tabStatus: 'loading' },
    { url: 'about:blank', pendingUrl: 'https://www.dtek-krem.com.ua/ua/shutdowns', tabStatus: 'loading' }
  ]) {
    const fields = { ...pageAddress, house: '' };
    const p = await popup({ ...loading, draft: { fields, resume: true, reopen: true, tabId: 7 } });
    assert.equal(p.elements.get('form-view').hidden, false);
    assert.equal(p.elements.get('address-site-offer').hidden, true);
    p.elements.get('house').value = '42';
    await p.elements.get('house').dispatch('input');
    await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
    assert.equal(p.elements.get('address-site-offer').hidden, true);
    assert.equal(p.navigation.length, 0);
    p.activatePage({ ...fields, house: '' }); await p.drain();
    assert.equal(p.elements.get('house').value, '42');
    assert.deepEqual(p.previews.at(-1), { ...fields, house: '42' });
    assert.equal(p.elements.get('address-site-offer').hidden, true);
  }
});

test('an unrelated loading website does not suppress the DTEK opening offer', async () => {
  const p = await popup({ url: 'https://example.com/', tabStatus: 'loading',
    draft: { fields: pageAddress, resume: true, tabId: 7 } });
  assert.equal(p.elements.get('address-site-offer').hidden, false);
});


test('refusing automatic closing hides only its checkbox and preserves one-time closing', async () => {
  const p = await popup({ modalOpen: true, popupOffer: true });
  assert.equal(p.elements.get('popup-offer-view').hidden, false);
  await p.elements.get('dismiss-popup-offer').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('popup-notice').hidden, false);
  assert.equal(p.elements.get('popup-notice-auto-close-option').hidden, true);
  await p.elements.get('close-site-popup').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('popup-notice').hidden, true);
  assert.equal(p.data.autoClosePopups, undefined);
});

test('the inline checkbox respects refusal across reopening and returns after 31 days', async () => {
  const now = Date.UTC(2026, 10, 19, 12);
  const day = 24 * 60 * 60 * 1000;
  for (const elapsed of [0, 30 * day, 31 * day - 1, 31 * day]) {
    const p = await popup({ modalOpen: true, popupOfferDismissedAt: now - elapsed });
    assert.equal(p.elements.get('popup-notice').hidden, false);
    assert.equal(p.elements.get('popup-notice-auto-close-option').hidden, elapsed < 31 * day);
  }
});


test('missing address parts appear under their card and the corresponding edit field', async () => {
  for (const [field, message] of [['city', 'Цього населеного пункту'], ['street', 'Цієї вулиці'], ['house', 'Цього будинку']]) {
    const p = await popup({ lookupField: field });
    assert.ok(renderedText(p).includes(message));
    editFixture(p); await p.drain();
    assert.equal(p.elements.get(field + '-lookup-issue').hidden, false);
    assert.ok(p.elements.get(field + '-lookup-issue').textContent.includes(message));
    p.elements.get(field).value += ' нове';
    await p.elements.get(field).dispatch('input'); await p.drain();
    assert.equal(p.elements.get(field + '-lookup-issue').hidden, true);
  }
});

test('a missing draft building appears under its field and tab events do not repeat the lookup', async () => {
  const p = await popup({ pageFields: pageAddress, previewResult: { ok: false, missingField: 'house', notFound: true } });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  p.elements.get('house').value = '22';
  await p.elements.get('house').dispatch('input');
  await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
  assert.equal(p.elements.get('house-lookup-issue').hidden, false);
  assert.match(p.elements.get('house-lookup-issue').textContent, /Цього будинку/);
  const count = p.previews.length;
  p.activatePage(pageAddress); await p.drain();
  assert.equal(p.previews.length, count);
});

test('persisted missing-field hints render when an unfinished addition is reopened', async () => {
  const fields = { region: 'krem', city: 'Обухів', street: 'Каштанова', house: '20' };
  const p = await popup({ draft: { fields, tabId: 7, resume: true, lookupIssue: { field: 'street', fields } } });
  assert.equal(p.elements.get('street-lookup-issue').hidden, false);
});

test('a successful background lookup clears the hint in an already open edit form', async () => {
  const p = await popup({ lookupField: 'house' });
  editFixture(p); await p.drain();
  assert.equal(p.elements.get('house-lookup-issue').hidden, false);
  p.data.addressLookupResults = {};
  p.storageChanged({ addressLookupResults: { newValue: {} } }, 'local'); await p.drain();
  assert.equal(p.elements.get('house-lookup-issue').hidden, true);
});

test('a successful draft lookup clears its hint while the addition form stays open', async () => {
  const fields = { region: 'krem', city: 'Обухів', street: 'Каштанова', house: '20' };
  const p = await popup({ draft: { fields, tabId: 7, resume: true, lookupIssue: { field: 'house', fields } } });
  assert.equal(p.elements.get('house-lookup-issue').hidden, false);
  p.storageChanged({ 'address-add-draft': { newValue: { fields, tabId: 7, resume: true } } }, 'session');
  await p.drain();
  assert.equal(p.elements.get('house-lookup-issue').hidden, true);
});
