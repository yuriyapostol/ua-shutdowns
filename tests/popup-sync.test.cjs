const { fixtureState } = require('./storage-fixture.cjs');
const { i18nFixtureSource } = require('./i18n-fixture.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

async function popup({ popupOfferDismissedAt, tabStatus = 'complete', pendingUrl, modalOpen = false, url = 'https://www.dtek-krem.com.ua/ua/shutdowns', unavailable = false, uiLocale = 'uk', interfaceLanguage, failLanguageSave = false, house = '17', pageFields = null, draft = null, navigationError = false, captureResult = true, returnToList = false, popupOffer = false, observedAt, autoRefreshMinutes, scheduleLines = [[[60, 120]]], lookupField = null, refreshIssue = null, previewResult = null, extraAddresses = [], formContext = null, refreshIssueRecords = {}, clipboardWrite = null } = {}) {
  class Element {
    constructor() { this.children = []; this.value = ''; this.dataset = {}; this.hidden = false; this.events = new Map(); this.attributes = new Map(); this.style = {}; this.scrollHeight = 200; }
    get classList() {
      return {
        contains: name => (this.className || '').split(/\s+/).includes(name),
        toggle: (name, enabled) => {
          const names = new Set((this.className || '').split(/\s+/).filter(Boolean));
          if (enabled ?? !names.has(name)) names.add(name);
          else names.delete(name);
          this.className = [...names].join(' ');
          return names.has(name);
        }
      };
    }
    insertBefore(child, before) { this.children = this.children.filter(item => item !== child); const index = this.children.indexOf(before); this.children.splice(index < 0 ? this.children.length : index, 0, child); }
    append(...children) {
      for (const child of children) {
        if (child.parentElement) child.parentElement.children = child.parentElement.children.filter(item => item !== child);
        child.parentElement = this;
        this.children.push(child);
      }
    }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    getBoundingClientRect() { return { top: 100, bottom: 124, left: 100, right: 300, width: 200, height: 200 }; }
    querySelector() { return this.children.find(child => !child.disabled); }
    remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this); }
    addEventListener(type, fn) { this.events.set(type, fn); }
    dispatch(type) { return this.events.get(type)?.({ target: this, currentTarget: this, preventDefault() {} }); }
    focus() {}
  }
  const elements = new Map();
  const document = {
    body: new Element(),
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
  const data = { interfaceLanguage, scheduleData: fixtureState([{ id: 'fixture', region: 'krem', city: 'Обухів', street: 'Миру', house, queue: '5.2', schedules: { [date]: { date, lines: scheduleLines, queue: '5.2' } } }, ...extraAddresses]) };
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
  if (refreshIssue) session['automatic-refresh-issue:fixture'] = structuredClone(refreshIssue);
  if (formContext) session['address-form-context'] = structuredClone(formContext);
  for (const [id, issue] of Object.entries(refreshIssueRecords)) session['automatic-refresh-issue:' + id] = structuredClone(issue);
  let closed = false;
  let activated;
  let updated;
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
    runtime: { getManifest: () => JSON.parse(readFileSync(require.resolve('../manifest.json'), 'utf8')), onMessage: { addListener(fn) { messageListener = fn; } }, async sendMessage(message) {
      navigation.push(structuredClone(message));
      if (navigationError) return { ok: false };
      if (['capture-new-address', 'capture-saved-address'].includes(message.type)) return { ok: true, captured: captureResult };
      return { ok: true, tabId: 7 };
    } },
    tabs: {
      onActivated: { addListener(fn) { activated = fn; } },
      onUpdated: { addListener(fn) { updated = fn; } },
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
  const clipboard = { async writeText(value) { if (clipboardWrite) await clipboardWrite(value); } };
  const scripts = [...readFileSync(require.resolve('../popup.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)]
    .map(match => match[1]).filter(file => !['i18n-catalogs.js', 'i18n.js'].includes(file));
  const source = scripts.map(file => readFileSync(require.resolve('../' + file), 'utf8')).join('\n');
  vm.runInNewContext(i18nFixtureSource(uiLocale) + '\n' + source, { chrome, document, URL, Intl, navigator: { clipboard }, window: { addEventListener() {}, innerWidth: 420, innerHeight: 600, close() { closed = true; } }, setTimeout, clearTimeout, crypto: require('node:crypto').webcrypto,
    Date: class extends Date { static now() { return Date.UTC(2026, 10, 19, 12); } } });
  const drain = async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); };
  await drain();
  return { calls, previews, navigation, session, clipboard, modal(value) { modalOpen = value; messageListener({ type: 'refresh-popup-notice' }, {}, () => {}); }, activatePage(value) { pageFields = value; activated?.(); }, updateTab(changes) { tabStatus = changes.status || tabStatus; updated?.(7, changes, { active: true }); }, storageChanged: (...args) => storageChanged(...args), get closed() { return closed; }, drain, elements, data, document, chrome };
}

function renderedText(p) {
  const visit = element => [element.textContent || '', ...element.children.map(visit)].join(' ');
  return visit(p.elements.get('address-list'));
}

function addressNotices(p) {
  return p.elements.get('address-list').children.flatMap(group => group.children)
    .filter(node => node.className?.split(' ').includes('address-feedback'));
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
    [['bg', 'Български'], ['crh', 'Qırımtatarca'], ['cs', 'Čeština'], ['da', 'Dansk'],
      ['de', 'Deutsch'], ['en', 'English'], ['es', 'Español'], ['et', 'Eesti'], ['fi', 'Suomi'],
      ['fr', 'Français'], ['hu', 'Magyar'], ['it', 'Italiano'], ['lt', 'Lietuvių'], ['lv', 'Latviešu'],
      ['nl', 'Nederlands'], ['no', 'Norsk bokmål'], ['pl', 'Polski'], ['pt_PT', 'Português (Portugal)'],
      ['ro', 'Română'], ['sk', 'Slovenčina'], ['sv', 'Svenska'], ['uk', 'Українська']]);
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
  assert.equal(p.elements.get('settings-save-error').hidden, false);
  assert.equal(p.elements.get('status').textContent, '');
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
  edit.dispatch('click');
  return p.document.body.children.find(element => element.className === 'address-menu').children[0].dispatch('click');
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
    assert.match(visit(row), language === 'uk' ? /Днів: 2\s+Записів: 3/ : /Days: 2\s+Records: 3/);
    assert.match(visit(row), /Миру, 17/);
    assert.doesNotMatch(visit(row), /01:00/);
    const button = row.children[2].children[0];
    assert.equal(button.children.length, 1);
    assert.equal(button.children[0].className, 'ui-icon icon-delete');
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
  editFixture(p);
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

test('editing reconnects a disconnected existing regional page without asking the user to open it', async () => {
  const p = await popup();
  const send = p.chrome.runtime.sendMessage;
  p.chrome.runtime.sendMessage = async message => message.type === 'restore-address-page' ?
    (p.navigation.push(structuredClone(message)), { ok: true, reloading: true }) : send(message);
  editFixture(p); await p.drain();
  assert.equal(p.navigation.length, 1);
  assert.equal(p.navigation[0].type, 'restore-address-page');
  assert.equal(p.navigation[0].tabId, 7);
  assert.equal(p.navigation[0].editingId, 'fixture');
  assert.equal(p.navigation[0].fields.house, '17');
  assert.equal(p.elements.get('address-site-offer').hidden, true);
  assert.equal(p.elements.get('save-address').getAttribute('aria-busy'), 'true');
  assert.equal(p.elements.get('save-address').disabled, true);
  p.activatePage({ region: 'krem', city: 'Обухів', street: 'Миру', house: '17' }); await p.drain();
  assert.equal(p.navigation.length, 1, 'A restored page must not reload again');
  assert.equal(p.elements.get('save-address').getAttribute('aria-busy'), 'false');
  p.elements.get('house').value = '18';
  await p.elements.get('house').dispatch('input');
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.previews.at(-1).house, '18');
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.navigation.at(-1).type, 'capture-saved-address');
});

test('recovery cannot leave the save icon loading when tab completion precedes the worker response', async () => {
  const p = await popup();
  let release;
  let recoveryCount = 0;
  p.chrome.runtime.sendMessage = message => {
    assert.equal(message.type, 'restore-address-page');
    recoveryCount++;
    return new Promise(resolve => { release = resolve; });
  };
  editFixture(p); await p.drain();
  p.updateTab({ status: 'complete' });
  release({ ok: true, reloading: true }); await p.drain();
  assert.equal(p.elements.get('save-address').getAttribute('aria-busy'), 'false');
  assert.equal(recoveryCount, 1);
  assert.doesNotMatch(p.elements.get('address-site-message').textContent, /Відкрийте сайт ДТЕК/);
});

test('ordinary editing previews field changes on DTEK without opening the site again', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const fields = { region: 'krem', city: 'Обухів', street: 'Миру', house: '17' };
  const p = await popup({ pageFields: fields });
  editFixture(p); await p.drain();
  assert.equal(p.previews.length, 0, 'Opening editing does not change the site');
  p.elements.get('house').value = '18';
  await p.elements.get('house').dispatch('input');
  t.mock.timers.tick(350); await p.drain();
  assert.equal(p.previews.length, 1);
  assert.equal(p.previews[0].house, '18');
  assert.equal(p.session['address-add-draft'].editingId, 'fixture');
  assert.equal(p.data.scheduleData.addresses[0].house, '17', 'Preview does not save edits');
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.data.scheduleData.addresses[0].house, '18');
  assert.equal(p.navigation.at(-1).type, 'capture-saved-address');
  assert.equal(p.session['address-add-draft'], undefined);
});

test('ordinary editing flushes pending field changes when saving before the debounce', async () => {
  const p = await popup({ pageFields: { region: 'krem', city: 'Обухів', street: 'Миру', house: '17' } });
  editFixture(p); await p.drain();
  p.elements.get('house').value = '18';
  await p.elements.get('house').dispatch('input');
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.previews.length, 1);
  assert.equal(p.previews[0].house, '18');
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.navigation.at(-1).type, 'capture-saved-address');
});

test('saving an edit starts a fresh update if the current regional page cannot be captured', async () => {
  const p = await popup({ pageFields: { region: 'krem', city: 'Обухів', street: 'Миру', house: '17' }, captureResult: false });
  editFixture(p); await p.drain();
  p.elements.get('house').value = '18';
  await p.elements.get('house').dispatch('input');
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.deepEqual(p.navigation.map(message => message.type), ['capture-saved-address', 'open-address']);
  assert.equal(p.navigation.at(-1).addressId, 'fixture');
  assert.equal(p.navigation.at(-1).showAddresses, true);
});

test('saving a corrected address captures the matching page and clears the unverified warning', async () => {
  const fields = { region: 'krem', city: 'Обухів', street: 'Миру', house: '18' };
  const p = await popup({ pageFields: fields, draft: { fields, resume: true, tabId: 7, editingId: 'fixture', editingRevision: 1 } });
  const send = p.chrome.runtime.sendMessage;
  p.chrome.runtime.sendMessage = async message => {
    const response = await send(message);
    if (message.type === 'capture-saved-address') {
      const saved = p.data.scheduleData.addresses.find(address => address.id === message.addressId);
      assert.equal(saved.house, '18');
      assert.equal(saved.queueVerified, false, 'The changed address needs confirmation from the site');
      saved.queue = '5.2'; saved.queueVerified = true;
    }
    return response;
  };
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.data.scheduleData.addresses[0].id, 'fixture');
  assert.equal(p.data.scheduleData.addresses[0].queueVerified, true);
  assert.equal(p.navigation.at(-1).type, 'capture-saved-address');
  assert.equal(p.navigation.at(-1).pageToken, 'test-document');
  assert.doesNotMatch(renderedText(p), /Черга для цієї адреси ще не підтверджена/);
  assert.equal(p.navigation.some(message => message.type === 'open-address'), false);
});

test('editing finishes a pending site preview before confirming and capturing the corrected address', async () => {
  const fields = { region: 'krem', city: 'Обухів', street: 'Миру', house: '18' };
  const p = await popup({ pageFields: fields, draft: { fields, resume: true, tabId: 7, editingId: 'fixture', editingRevision: 1 } });
  p.elements.get('house').value = '19';
  await p.elements.get('house').dispatch('input');
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.previews.length, 1);
  assert.equal(p.previews[0].house, '19');
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.data.scheduleData.addresses[0].house, '19');
  assert.equal(p.navigation.at(-1).type, 'capture-saved-address');
  assert.equal(p.session['address-add-draft'], undefined);
});

test('saving an edited address cannot confirm its queue from a different page address', async () => {
  const p = await popup({ pageFields: { region: 'krem', city: 'Обухів', street: 'Миру', house: '17' } });
  editFixture(p); await p.drain();
  p.elements.get('house').value = '18';
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.data.scheduleData.addresses[0].queueVerified, false);
  assert.equal(p.navigation.some(message => message.type === 'capture-saved-address'), false);
  assert.match(renderedText(p), /Черга для цієї адреси ще не підтверджена/);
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
  const feedback = addressNotices(p).find(node => node.dataset.addressId === p.data.scheduleData.addresses[1].id);
  assert.match(feedback.textContent, /Адресу збережено, але не вдалося відкрити графік/);
  assert.equal(feedback.dataset.tone, 'error');
  assert.equal(p.elements.get('status').textContent, '');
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

test('the save icon stays animated through overlapping address previews and restores after failure', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup({ pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  const button = p.elements.get('save-address');
  const icon = () => button.children[0].className;
  assert.equal(icon(), 'ui-icon icon-check');
  const send = p.chrome.tabs.sendMessage;
  const releases = [];
  p.chrome.tabs.sendMessage = (id, message, options) => message.type === 'preview-address-draft' ?
    new Promise(resolve => releases.push(resolve)) : send(id, message, options);
  p.elements.get('house').value = '24';
  await p.elements.get('house').dispatch('input');
  assert.equal(icon(), 'ui-icon icon-loading', 'Loading starts during the input debounce');
  t.mock.timers.tick(350); await p.drain();
  p.elements.get('house').value = '25';
  await p.elements.get('house').dispatch('input');
  t.mock.timers.tick(350); await p.drain();
  assert.equal(releases.length, 2);
  releases[0]({ ok: true }); await p.drain();
  assert.equal(icon(), 'ui-icon icon-loading', 'An older preview cannot clear the current indicator');
  releases[1]({ ok: false }); await p.drain();
  assert.equal(icon(), 'ui-icon icon-check');
  assert.equal(button.getAttribute('aria-busy'), 'false');
});

test('the save icon animates while saving and restores when saving fails', async () => {
  const p = await popup({ pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  p.elements.get('house').value = '24';
  await p.elements.get('house').dispatch('input');
  let failSave;
  p.chrome.storage.local.set = () => new Promise((resolve, reject) => { failSave = reject; });
  const saving = p.elements.get('address-form').dispatch('submit');
  await p.drain();
  const button = p.elements.get('save-address');
  assert.equal(button.children[0].className, 'ui-icon icon-loading');
  assert.equal(button.getAttribute('aria-busy'), 'true');
  assert.equal(button.disabled, true);
  failSave(Error('Storage unavailable')); await saving; await p.drain();
  assert.equal(button.children[0].className, 'ui-icon icon-check');
  assert.equal(button.getAttribute('aria-busy'), 'false');
  assert.equal(p.elements.get('form-view').hidden, false);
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

test('an address lookup failure appears under the house and leaves the regional invitation hidden', async () => {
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
  assert.equal(p.elements.get('address-site-offer').hidden, true);
  assert.equal(p.elements.get('house-lookup-issue').hidden, false);
  assert.match(p.elements.get('house-lookup-issue').textContent, /Не вдалося знайти адресу/);
  const writes = noticeMutations(p);
  await p.elements.get('house').dispatch('change');
  p.elements.get('house').value = '43'; await p.elements.get('house').dispatch('input');
  await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
  assert.equal(previews, 2);
  assert.deepEqual(writes, []);
});

function addressCards(p) {
  return p.elements.get('address-list').children.flatMap(section => section.children.filter(row => row.classList.contains('address-card')));
}

test('the address shown on the active DTEK page is marked using its full address', async () => {
  const p = await popup({ unavailable: true, pageFields: { region: 'krem', city: 'м. Обухів', street: 'вул. Миру', house: '17' } });
  const [row] = addressCards(p);
  assert.equal(row.dataset.current, 'true');
  assert.equal(row.classList.contains('address-card-current'), true);
  assert.equal(row.getAttribute('aria-current'), 'location');
  p.activatePage({ region: 'krem', city: 'м. Обухів', street: 'вул. Миру', house: '18' }); await p.drain();
  assert.equal(row.dataset.current, 'false');
  assert.equal(row.classList.contains('address-card-current'), false);
  assert.equal(row.getAttribute('aria-current'), null);
  p.activatePage(null); await p.drain();
  assert.equal(row.dataset.current, 'false');
  assert.equal(row.classList.contains('address-card-current'), false);
});

test('a newly captured address remains visible and is marked as current in the list', async () => {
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

test('refresh loading follows the address across navigation and restores the icon on completion', async () => {
  const p = await popup({ extraAddresses: [{ id: 'other', region: 'krem', city: 'Обухів', street: 'Миру', house: '18' }] });
  const refresh = index => addressCards(p)[index].children[0].children[2].children[0];
  const icon = index => refresh(index).children[0].children[0];
  let release;
  p.chrome.runtime.sendMessage = () => new Promise(resolve => { release = resolve; });
  const opening = refresh(0).dispatch('click');
  await p.drain();
  assert.equal(icon(0).className, 'ui-icon icon-loading');
  assert.equal(icon(0).src, 'images/loading.svg');
  assert.equal(icon(1).className, 'ui-icon icon-refresh');
  p.storageChanged({ 'address-for-tab:7': { newValue: { id: 'fixture', pending: true } } }, 'session');
  release({ ok: true }); await opening; await p.drain();
  assert.equal(icon(0).className, 'ui-icon icon-loading');
  p.storageChanged({
    'address-loading:7': { newValue: { id: 'fixture', refreshToken: 'run' } },
    'address-for-tab:7': { newValue: { id: 'fixture', pageToken: 'page' } }
  }, 'session');
  assert.equal(refresh(0).getAttribute('aria-busy'), 'true');
  p.storageChanged({ 'address-loading:7': { oldValue: { id: 'fixture' } } }, 'session');
  assert.equal(icon(0).className, 'ui-icon icon-refresh');
  assert.equal(refresh(0).getAttribute('aria-busy'), 'false');
});

test('a failed refresh command restores the refresh icon', async () => {
  const p = await popup({ navigationError: true });
  await addressCards(p)[0].children[0].children[2].children[0].dispatch('click'); await p.drain();
  const refresh = addressCards(p)[0].children[0].children[2].children[0];
  assert.equal(refresh.children[0].children[0].className, 'ui-icon icon-refresh');
});

test('the address row opens viewing while the refresh timestamp keeps its refresh action', async () => {
  const observedAt = Date.UTC(2026, 10, 19, 9, 7);
  const p = await popup({ unavailable: true, observedAt });
  const row = addressCards(p)[0], info = row.children[0];
  const refresh = info.children[2].children[0];
  assert.equal(info.className, 'address-info');
  assert.equal(info.events.has('click'), false);
  await info.dispatch('click');
  assert.equal(p.navigation.length, 0);
  assert.equal(refresh.className, 'address-refresh');
  assert.equal(refresh.children[0].children[0].className, 'ui-icon icon-refresh');
  assert.equal(refresh.children[1].dateTime, new Date(observedAt).toISOString());
  assert.equal(refresh.children[1].textContent, new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' }).format(new Date(observedAt)));
  assert.match(refresh.title, /Оновлено:/);
  const view = info.children[1].children[0];
  assert.equal(view.className, 'address-view');
  assert.equal(view.children.length, 2);
  assert.match(view.getAttribute('aria-label'), /Обухів, Миру, 17/);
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
  await addressCards(p)[0].children[0].children[1].children[0].dispatch('click'); await p.drain();
  assert.equal(p.navigation[1].type, 'view-address');
  assert.equal(p.navigation[1].addressId, 'fixture');
  assert.equal(p.closed, true);
});

test('refresh tooltip and accessible label use the selected language, including Crimean Tatar date names', async () => {
  const observedAt = Date.UTC(2026, 10, 19, 9, 7);
  const p = await popup({ unavailable: true, observedAt, uiLocale: 'uk', interfaceLanguage: 'crh' });
  const refresh = () => addressCards(p)[0].children[0].children[2].children[0];
  assert.match(refresh().title, /^Yañartıldı: 19 noyabr 2026, \d{2}:\d{2}$/);
  assert.match(refresh().title, /\d{2}:\d{2}/);
  assert.doesNotMatch(refresh().title, /листопада|November|Оновлено| at /);
  assert.ok(refresh().getAttribute('aria-label').includes(refresh().title));
  assert.equal(refresh().children[1].dateTime, new Date(observedAt).toISOString());
  const select = p.elements.get('interface-language');
  select.value = 'en';
  await select.dispatch('change');
  assert.match(refresh().title, /^Updated: November 19, 2026/);
  select.value = 'crh';
  await select.dispatch('change');
  assert.match(refresh().title, /^Yañartıldı: 19 noyabr 2026, \d{2}:\d{2}$/);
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
    assert.ok(info.children[0].children[1].className.split(' ').includes('address-queue'));
    assert.equal(info.children[0].children[1].textContent, queueLabel);
    assert.equal(info.children[0].children[1].events.has('click'), false);
    assert.equal(info.children[0].title, undefined);
    assert.equal(info.children[1].children[0].children[0].textContent, 'Миру');
    assert.equal(info.children[1].children[0].children[1].textContent, ', 17');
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

test('automatic refresh starts enabled at 30 minutes and validates changes', async () => {
  const p = await popup({ unavailable: true });
  const checkbox = p.elements.get('auto-refresh-enabled');
  const interval = p.elements.get('auto-refresh-minutes');
  const panel = p.elements.get('auto-refresh-settings');
  assert.equal(checkbox.checked, true);
  assert.equal(panel.hidden, false);
  assert.equal(interval.value, 30);
  interval.value = '45'; await interval.dispatch('change');
  assert.equal(p.data.autoRefreshMinutes, 45);
  interval.value = '1.5'; await interval.dispatch('change');
  assert.equal(p.data.autoRefreshMinutes, 45);
  assert.equal(interval.getAttribute('aria-invalid'), 'true');
  checkbox.checked = false; await checkbox.dispatch('change');
  assert.equal(p.data.autoRefreshMinutes, 0);
  assert.equal(panel.hidden, true);
});

test('an explicitly disabled automatic refresh stays disabled and reenables at 30 minutes', async () => {
  const p = await popup({ unavailable: true, autoRefreshMinutes: 0 });
  const checkbox = p.elements.get('auto-refresh-enabled');
  assert.equal(checkbox.checked, false);
  assert.equal(p.elements.get('auto-refresh-settings').hidden, true);
  assert.equal(p.elements.get('auto-refresh-minutes').value, 30);
  checkbox.checked = true; await checkbox.dispatch('change');
  assert.equal(p.data.autoRefreshMinutes, 30);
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


test('an automatic refresh issue offers Open under its address and delegates continuation to the worker', async () => {
  const observedAt = Date.UTC(2026, 10, 19, 10);
  const p = await popup({ observedAt, autoRefreshMinutes: 60, refreshIssue: { revision: 1, observedAt } });
  const notice = p.elements.get('address-list').children[0].children.find(child => child.className?.includes('address-refresh-issue'));
  assert.ok(notice);
  assert.match(notice.children[0].textContent, /Не вдалось автоматично оновити/);
  const button = notice.children[1];
  assert.equal(button.textContent, 'Відкрити');
  await button.dispatch('click'); await p.drain();
  assert.ok(p.navigation.some(message => message.type === 'open-auto-refresh-address' && message.addressId === 'fixture'));
  p.storageChanged({ 'automatic-refresh-issue:fixture': { oldValue: { revision: 1, observedAt } } }, 'session');
  await p.drain();
  assert.doesNotMatch(renderedText(p), /Не вдалось автоматично оновити/);
});

test('automatic refresh issues disappear after new data or address changes and stay hidden when disabled', async () => {
  const observedAt = Date.UTC(2026, 10, 19, 10);
  for (const options of [
    { refreshIssue: { revision: 1, observedAt: observedAt - 1 }, autoRefreshMinutes: 60 },
    { refreshIssue: { revision: 2, observedAt }, autoRefreshMinutes: 60 },
    { refreshIssue: { revision: 1, observedAt }, autoRefreshMinutes: 0 }
  ]) {
    const p = await popup({ observedAt, ...options });
    assert.doesNotMatch(renderedText(p), /Не вдалось автоматично оновити/);
  }
});


test('editing offers the regional site and updates the notice when the region changes', async () => {
  const p = await popup({ url: 'https://example.com/' });
  editFixture(p); await p.drain();
  assert.equal(p.elements.get('address-site-offer').hidden, false);
  assert.match(p.elements.get('address-site-message').textContent, /Київська/);
  assert.equal(p.elements.get('open-address-site').hidden, false);
  p.elements.get('region').value = 'oem';
  await p.elements.get('region').dispatch('change'); await p.drain();
  assert.match(p.elements.get('address-site-message').textContent, /Одеська/);
  assert.deepEqual(p.previews, []);
  assert.equal(p.session['address-add-draft'].editingId, 'fixture');
  assert.equal(p.session['address-add-draft'].fields.region, 'oem');
  p.activatePage({ ...pageAddress, region: 'oem' }); await p.drain();
  assert.equal(p.elements.get('address-site-offer').hidden, true);
});

test('opening the site from editing stages current fields and preserves the saved address', async () => {
  const p = await popup({ url: 'https://example.com/' });
  const before = JSON.stringify(p.data.scheduleData);
  editFixture(p); await p.drain();
  p.elements.get('house').value = '22';
  await p.elements.get('house').dispatch('input'); await p.drain();
  await p.elements.get('open-address-site').dispatch('click'); await p.drain();
  const request = p.navigation.find(message => message.type === 'open-address-setup');
  assert.equal(request.editingId, 'fixture');
  assert.equal(request.editingRevision, 1);
  assert.equal(request.fields.house, '22');
  assert.equal(p.session['address-add-draft'].editingId, 'fixture');
  assert.equal(JSON.stringify(p.data.scheduleData), before);
});

test('failed site navigation in editing shows the retry notice with Open', async () => {
  const p = await popup({ url: 'https://example.com/', navigationError: true });
  editFixture(p); await p.drain();
  await p.elements.get('open-address-site').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('address-site-offer').hidden, false);
  assert.match(p.elements.get('address-site-message').textContent, /Не вдалося зв’язатися/);
  assert.equal(p.elements.get('open-address-site').hidden, false);
});

test('returning from the site restores editing, empty fields and its missing-field notice', async () => {
  const fields = { region: 'krem', city: 'Обухів', street: 'Нова', house: '' };
  const p = await popup({ pageFields: { ...pageAddress, house: '99' }, draft: {
    fields, resume: true, tabId: 7, editingId: 'fixture', editingRevision: 1,
    lookupIssue: { field: 'street', fields }
  } });
  assert.equal(p.elements.get('screen-title').textContent, 'Редагування адреси');
  assert.equal(p.elements.get('house').value, '');
  assert.equal(p.elements.get('street').value, 'Нова');
  assert.equal(p.elements.has('delete-address'), false);
  assert.equal(p.elements.get('save-address').disabled, false);
  assert.equal(p.elements.get('street-lookup-issue').hidden, false);
  assert.match(p.elements.get('street-lookup-issue').textContent, /Цієї вулиці/);
  assert.equal(p.session['address-add-draft'].editingId, 'fixture');
  assert.deepEqual(p.previews, []);
});

test('an outdated editing draft cannot become a new address or overwrite newer edits', async () => {
  const p = await popup({ draft: { fields: pageAddress, resume: true, editingId: 'fixture', editingRevision: 2 } });
  assert.equal(p.elements.get('home-view').hidden, false);
  assert.equal(p.elements.get('form-view').hidden, true);
  const feedback = addressNotices(p).find(node => node.dataset.addressId === 'fixture');
  assert.match(feedback.textContent, /Адресу змінено/);
  assert.equal(feedback.dataset.tone, 'warning');
  assert.equal(p.elements.get('status').textContent, '');
  assert.equal(p.session['address-add-draft'], undefined);
  assert.equal(p.data.scheduleData.addresses.length, 1);
});

test('all missing address components in additions use the same field notices as editing', async () => {
  for (const [field, message] of [['city', 'Цього населеного пункту'], ['street', 'Цієї вулиці'], ['house', 'Цього будинку']]) {
    const p = await popup({ pageFields: pageAddress, previewResult: { ok: false, missingField: field, notFound: true } });
    await p.elements.get('add-address').dispatch('click'); await p.drain();
    p.elements.get(field).value = 'Немає';
    await p.elements.get(field).dispatch('input');
    await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
    assert.equal(p.elements.get(field + '-lookup-issue').hidden, false);
    assert.ok(p.elements.get(field + '-lookup-issue').textContent.includes(message));
    assert.equal(p.elements.get('address-site-offer').hidden, true);
  }
});


test('a site connection failure during lookup keeps the Open retry action available', async () => {
  const p = await popup({ pageFields: pageAddress, previewResult: { ok: false } });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  p.elements.get('house').value = '42';
  await p.elements.get('house').dispatch('input');
  await new Promise(resolve => setTimeout(resolve, 400)); await p.drain();
  assert.match(p.elements.get('address-site-message').textContent, /Не вдалося зв’язатися/);
  assert.equal(p.elements.get('open-address-site').hidden, false);
});


test('a duplicate addition shows its error under the house and clears it when any address component changes', async () => {
  const fields = { region: 'krem', city: 'Обухів', street: 'Миру', house: '17' };
  for (const key of Object.keys(fields)) {
    const p = await popup({ url: 'https://example.com/', draft: { fields, resume: true } });
    await p.elements.get('address-form').dispatch('submit'); await p.drain();
    assert.equal(p.elements.get('form-view').hidden, false);
    assert.equal(p.elements.get('house-lookup-issue').hidden, false);
    assert.equal(p.elements.get('house-lookup-issue').textContent, 'Таку адресу вже додано.');
    assert.equal(p.elements.get('status').textContent, '');
    assert.equal(p.data.scheduleData.addresses.length, 1);
    p.elements.get(key).value = key === 'region' ? 'oem' : fields[key] + ' інше';
    await p.elements.get(key).dispatch('input'); await p.drain();
    assert.equal(p.elements.get('house-lookup-issue').hidden, true);
    await p.elements.get('nav-back').dispatch('click'); await p.drain();
  }
});

test('a duplicate edit returns from confirmation to the house field without changing saved addresses', async () => {
  const p = await popup({ url: 'https://example.com/' });
  const first = p.data.scheduleData.addresses[0];
  p.data.scheduleData.addresses.push({ ...first, id: 'another', house: '18' });
  p.data.scheduleData.histories.another = {};
  const before = JSON.stringify(p.data.scheduleData);
  editFixture(p); await p.drain();
  p.elements.get('house').value = '18';
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.elements.get('identity-confirm-view').hidden, false);
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('form-view').hidden, false);
  assert.equal(p.elements.get('house').value, '18');
  assert.equal(p.elements.get('house-lookup-issue').hidden, false);
  assert.equal(p.elements.get('house-lookup-issue').textContent, 'Таку адресу вже додано.');
  assert.equal(p.elements.get('status').textContent, '');
  assert.equal(JSON.stringify(p.data.scheduleData), before);
});


test('empty fields are validated together inline, and entering each value clears only its own warning', async () => {
  const p = await popup({ url: 'https://example.com/' });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  const expected = { region: 'Оберіть регіональне представництво.', city: 'Вкажіть населений пункт.',
    street: 'Вкажіть вулицю.', house: 'Вкажіть номер будинку.' };
  for (const [field, message] of Object.entries(expected)) {
    assert.equal(p.elements.get(field + '-lookup-issue').hidden, false);
    assert.equal(p.elements.get(field + '-lookup-issue').textContent, message);
    assert.equal(p.elements.get(field).getAttribute('aria-invalid'), 'true');
  }
  assert.equal(p.elements.get('status').textContent, '');
  assert.equal(p.data.scheduleData.addresses.length, 1);
  p.elements.get('region').value = 'krem';
  await p.elements.get('region').dispatch('change'); await p.drain();
  assert.equal(p.elements.get('region-lookup-issue').hidden, true);
  assert.equal(p.elements.get('city-lookup-issue').hidden, false);
  p.elements.get('city').value = 'Нове місто';
  await p.elements.get('city').dispatch('input'); await p.drain();
  assert.equal(p.elements.get('city-lookup-issue').hidden, true);
  assert.equal(p.elements.get('street-lookup-issue').hidden, false);
  await p.elements.get('nav-back').dispatch('click'); await p.drain();
});

test('each missing field is validated independently in both forms, including whitespace-only input', async () => {
  const values = { region: 'krem', city: 'Обухів', street: 'Миру', house: '99' };
  for (const editing of [false, true]) {
    for (const field of ['city', 'street', 'house']) {
      const p = await popup({ url: 'https://example.com/', ...(editing ? {} : { draft: { fields: values, resume: true } }) });
      if (editing) { editFixture(p); await p.drain(); }
      p.elements.get(field).value = '   ';
      await p.elements.get('address-form').dispatch('submit'); await p.drain();
      for (const other of ['city', 'street', 'house']) assert.equal(p.elements.get(other + '-lookup-issue').hidden, other !== field);
      assert.equal(p.elements.get('status').textContent, '');
      assert.equal(p.elements.get('identity-confirm-view').hidden, true);
    }
  }
});

test('ambiguous localities show their warning under the city instead of the general status', async () => {
  const fields = { region: 'krem', city: 'Тестове', street: 'Нова', house: '99' };
  const p = await popup({ url: 'https://example.com/', draft: { fields, resume: true }, extraAddresses: [
    { ...fields, id: 'city-address', city: 'м. Тестове', house: '1' },
    { ...fields, id: 'village-address', city: 'с. Тестове', house: '1' }
  ] });
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.equal(p.elements.get('city-lookup-issue').hidden, false);
  assert.match(p.elements.get('city-lookup-issue').textContent, /кілька населених пунктів/);
  assert.equal(p.elements.get('house-lookup-issue').hidden, true);
  assert.equal(p.elements.get('status').textContent, '');
  assert.equal(p.data.scheduleData.addresses.length, 3);
});

test('technical save errors and conflict warnings are placed above the confirmation buttons with different tones', async () => {
  const p = await popup({ url: 'https://example.com/' });
  editFixture(p); await p.drain();
  p.elements.get('house').value = '18';
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  const write = p.chrome.storage.local.set;
  p.chrome.storage.local.set = async () => { throw Error('Storage unavailable'); };
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('status').parentElement, p.elements.get('identity-form-feedback'));
  assert.equal(p.elements.get('status').dataset.tone, 'error');
  p.chrome.storage.local.set = write;
  p.data.scheduleData.addresses[0].revision++;
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('status').parentElement, p.elements.get('identity-form-feedback'));
  assert.equal(p.elements.get('status').dataset.tone, 'warning');
  assert.match(p.elements.get('status').textContent, /Адресу змінено/);
});

test('an address deleted while editing shows a warning above the confirmation buttons', async () => {
  const p = await popup({ url: 'https://example.com/' });
  editFixture(p); await p.drain();
  p.elements.get('house').value = '18';
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  p.data.scheduleData.addresses = [];
  p.data.scheduleData.histories = {};
  await p.elements.get('confirm-address-correction').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('status').parentElement, p.elements.get('identity-form-feedback'));
  assert.equal(p.elements.get('status').dataset.tone, 'warning');
  assert.equal(p.elements.get('status').textContent, 'Адресу вже видалено.');
});

test('saving progress remains neutral and appears above the form buttons while storage is pending', async () => {
  const values = { region: 'krem', city: 'Нове місто', street: 'Нова', house: '99' };
  const p = await popup({ url: 'https://example.com/', draft: { fields: values, resume: true } });
  let release;
  let pending = true;
  const write = p.chrome.storage.local.set;
  p.chrome.storage.local.set = async value => {
    if (pending) { pending = false; await new Promise(resolve => { release = resolve; }); }
    await write(value);
  };
  const saving = p.elements.get('address-form').dispatch('submit');
  await p.drain();
  assert.equal(p.elements.get('status').textContent, 'Збереження…');
  assert.equal(p.elements.get('status').dataset.tone, 'neutral');
  assert.equal(p.elements.get('status').parentElement, p.elements.get('address-form-feedback'));
  release(); await saving; await p.drain();
});


test('opening a site from editing and reopening a replaced draft retains editing and updates the same address', async () => {
  const first = await popup({ url: 'https://example.com/' });
  editFixture(first); await first.drain();
  first.elements.get('house').value = '22';
  await first.elements.get('house').dispatch('input'); await first.drain();
  await first.elements.get('open-address-site').dispatch('click'); await first.drain();
  const context = first.session['address-form-context'];
  assert.equal(context.editingId, 'fixture');
  const fields = structuredClone(context.fields);
  // Reopen after a worker writes the page fields without the editing metadata.
  const reopened = await popup({ pageFields: fields, formContext: context,
    draft: { fields, tabId: 7, resume: true, reopen: false } });
  assert.equal(reopened.elements.get('screen-title').textContent, 'Редагування адреси');
  assert.equal(reopened.elements.has('delete-address'), false);
  assert.equal(reopened.elements.get('house').value, '22');
  await reopened.elements.get('address-form').dispatch('submit'); await reopened.drain();
  await reopened.elements.get('confirm-address-correction').dispatch('click'); await reopened.drain();
  assert.equal(reopened.data.scheduleData.addresses.length, 1);
  assert.equal(reopened.data.scheduleData.addresses[0].id, 'fixture');
  assert.equal(reopened.data.scheduleData.addresses[0].house, '22');
  assert.equal(reopened.session['address-form-context'], undefined);
});

test('an editing context for other fields cannot change a new-address form into editing', async () => {
  const fields = { region: 'krem', city: 'Обухів', street: 'Нова', house: '99' };
  const p = await popup({ url: 'https://example.com/', draft: { fields, resume: true },
    formContext: { fields: { ...fields, house: '22' }, editingId: 'fixture', editingRevision: 1 } });
  assert.equal(p.elements.get('screen-title').textContent, 'Додавання адреси');
  assert.equal(p.elements.has('delete-address'), false);
});


test('automatic refresh shows at most one opening notice per region and keeps its action on an affected address', async () => {
  const issue = { revision: 1, observedAt: null };
  const p = await popup({ autoRefreshMinutes: 60, refreshIssueRecords: {
    fixture: issue, second: issue, third: issue, odessa: issue
  }, extraAddresses: [
    { id: 'second', region: 'krem', city: 'Обухів', street: 'Нова', house: '22' },
    { id: 'third', region: 'krem', city: 'Обухів', street: 'Нова', house: '23' },
    { id: 'odessa', region: 'oem', city: 'Одеса', street: 'Миру', house: '1' }
  ] });
  const groups = p.elements.get('address-list').children;
  const notices = group => group.children.filter(child => child.className?.includes('address-refresh-issue'));
  assert.equal(groups.length, 2);
  for (const group of groups) assert.equal(notices(group).length, 1);
  await notices(groups[0])[0].children[1].dispatch('click'); await p.drain();
  assert.equal(p.navigation.at(-1).addressId, 'fixture');
  p.storageChanged({ 'automatic-refresh-issue:fixture': { oldValue: issue } }, 'session'); await p.drain();
  const updated = p.elements.get('address-list').children;
  for (const group of updated) assert.equal(notices(group).length, 1);
  await notices(updated[0])[0].children[1].dispatch('click'); await p.drain();
  assert.equal(p.navigation.at(-1).addressId, 'second');
  p.storageChanged({
    'automatic-refresh-issue:second': { oldValue: issue },
    'automatic-refresh-issue:third': { oldValue: issue }
  }, 'session'); await p.drain();
  const finalGroups = p.elements.get('address-list').children;
  assert.equal(notices(finalGroups[0]).length, 0);
  assert.equal(notices(finalGroups[1]).length, 1);
});


test('opening progress and errors appear directly after the requested address card', async () => {
  const p = await popup({ extraAddresses: [{ id: 'second', region: 'krem', city: 'Обухів', street: 'Нова', house: '22' }] });
  let release;
  p.chrome.runtime.sendMessage = () => new Promise(resolve => { release = resolve; });
  const card = addressCards(p)[1];
  const refresh = card.children[0].children[2].children[0];
  const opening = refresh.dispatch('click'); await p.drain();
  let notice = addressNotices(p)[0];
  assert.equal(notice.dataset.addressId, 'second');
  assert.equal(notice.textContent, 'Відкриття графіка…');
  let siblings = notice.parentElement.children;
  assert.equal(siblings[siblings.indexOf(notice) - 1].className, 'address-card');
  assert.equal(p.elements.get('status').textContent, '');
  release({ ok: false }); await opening; await p.drain();
  notice = addressNotices(p)[0];
  assert.equal(notice.dataset.addressId, 'second');
  assert.equal(notice.textContent, 'Не вдалося відкрити графік. Спробуйте ще раз.');
  assert.equal(notice.dataset.tone, 'error');
  siblings = notice.parentElement.children;
  assert.equal(siblings[siblings.indexOf(notice) - 1], addressCards(p)[1]);
});

test('successful saving shows feedback only under the saved address and clears it after three seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup({ pageFields: pageAddress });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  const savedId = p.data.scheduleData.addresses[1].id;
  const notices = addressNotices(p);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].dataset.addressId, savedId);
  assert.equal(notices[0].textContent, 'Адресу збережено.');
  assert.equal(notices[0].dataset.tone, 'neutral');
  assert.equal(p.elements.get('status').textContent, '');
  t.mock.timers.tick(2999); await p.drain();
  assert.equal(addressNotices(p).length, 1);
  t.mock.timers.tick(1); await p.drain();
  assert.equal(addressNotices(p).length, 0);
});

test('the address saved timer cannot clear a newer schedule opening error', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup({ pageFields: pageAddress, navigationError: true });
  await p.elements.get('add-address').dispatch('click'); await p.drain();
  await p.elements.get('address-form').dispatch('submit'); await p.drain();
  assert.match(addressNotices(p)[0].textContent, /Адресу збережено, але не вдалося відкрити графік/);
  t.mock.timers.tick(3000); await p.drain();
  assert.match(addressNotices(p)[0].textContent, /Адресу збережено, але не вдалося відкрити графік/);
});

test('an invalid date uses the date feedback area and clears after selecting a valid day', async () => {
  const p = await popup();
  p.elements.get('schedule-date').value = '31.02.2026';
  await p.elements.get('schedule-date').dispatch('input');
  await p.elements.get('schedule-date').dispatch('change'); await p.drain();
  assert.equal(p.elements.get('date-feedback').hidden, false);
  assert.match(p.elements.get('date-feedback').textContent, /Введіть дійсну дату/);
  assert.equal(p.elements.get('status').textContent, '');
  assert.equal(addressNotices(p).length, 0);
  await p.elements.get('date-today').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('date-feedback').hidden, true);
  assert.equal(p.elements.get('schedule-date').getAttribute('aria-invalid'), null);
});

test('an editing conflict without a remaining address card falls back to the general home feedback', async () => {
  const p = await popup({ draft: { fields: pageAddress, resume: true, editingId: 'deleted-address', editingRevision: 1 } });
  assert.equal(addressNotices(p).length, 0);
  assert.match(p.elements.get('status').textContent, /Адресу змінено/);
  assert.equal(p.elements.get('status').parentElement, p.elements.get('home-feedback'));
  assert.equal(p.elements.get('status').dataset.tone, 'warning');
});


test('copy success is shown in the share feedback area and disappears after exactly three seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup();
  await addressCards(p)[0].children[2].children[0].dispatch('click'); await p.drain();
  await p.elements.get('copy-shared-schedule').dispatch('click'); await p.drain();
  const notice = p.elements.get('share-copy-status');
  assert.equal(notice.hidden, false);
  assert.equal(notice.textContent, 'Графік скопійовано.');
  assert.equal(notice.dataset.tone, 'neutral');
  assert.equal(p.elements.get('status').textContent, '');
  t.mock.timers.tick(2999); await p.drain();
  assert.equal(notice.hidden, false);
  t.mock.timers.tick(1); await p.drain();
  assert.equal(notice.hidden, true);
  assert.equal(notice.textContent, '');
});

test('copy errors use the red share feedback and cannot be cleared by an earlier success timer', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup();
  await addressCards(p)[0].children[2].children[0].dispatch('click'); await p.drain();
  await p.elements.get('copy-shared-schedule').dispatch('click'); await p.drain();
  t.mock.timers.tick(1000);
  p.clipboard.writeText = async () => { throw Error('Clipboard unavailable'); };
  await p.elements.get('copy-shared-schedule').dispatch('click'); await p.drain();
  t.mock.timers.tick(5000); await p.drain();
  const notice = p.elements.get('share-copy-status');
  assert.equal(notice.hidden, false);
  assert.equal(notice.textContent, 'Не вдалося скопіювати графік. Спробуйте ще раз.');
  assert.equal(notice.dataset.tone, 'error');
  assert.equal(p.elements.get('status').textContent, '');
});

test('finishing a copy after leaving the share screen cannot show a stale message', async () => {
  let release;
  const p = await popup({ clipboardWrite: () => new Promise(resolve => { release = resolve; }) });
  await addressCards(p)[0].children[2].children[0].dispatch('click'); await p.drain();
  const copying = p.elements.get('copy-shared-schedule').dispatch('click'); await p.drain();
  await p.elements.get('nav-back').dispatch('click'); await p.drain();
  release(); await copying; await p.drain();
  assert.equal(p.elements.get('share-copy-status').hidden, true);
  assert.equal(p.elements.get('status').textContent, '');
});


test('settings saved feedback disappears after three seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup();
  await p.elements.get('open-settings').dispatch('click');
  p.elements.get('auto-close-popups').checked = false;
  await p.elements.get('auto-close-popups').dispatch('change'); await p.drain();
  assert.equal(p.elements.get('status').textContent, 'Налаштування збережено.');
  t.mock.timers.tick(2999); await p.drain();
  assert.equal(p.elements.get('status').textContent, 'Налаштування збережено.');
  t.mock.timers.tick(1); await p.drain();
  assert.equal(p.elements.get('status').textContent, '');
});

test('Save retries the intended value for each setting even after its control has rolled back', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [control, property, value, storedKey, expected] of [
    ['interface-language', 'value', 'en', 'interfaceLanguage', 'en'],
    ['auto-close-popups', 'checked', false, 'autoClosePopups', false],
    ['auto-refresh-minutes', 'value', '42', 'autoRefreshMinutes', 42],
    ['archive-retention-days', 'value', '90', 'archiveRetentionDays', 90]
  ]) {
    const p = await popup();
    await p.elements.get('open-settings').dispatch('click');
    const write = p.chrome.storage.local.set;
    p.chrome.storage.local.set = async () => { throw Error('Storage unavailable'); };
    p.elements.get(control)[property] = value;
    await p.elements.get(control).dispatch('change'); await p.drain();
    assert.equal(p.elements.get('settings-save-error').hidden, false);
    assert.equal(p.elements.get('status').textContent, '');
    p.chrome.storage.local.set = write;
    await p.elements.get('retry-settings-save').dispatch('click'); await p.drain();
    assert.equal(p.data[storedKey], expected);
    assert.equal(p.elements.get('settings-save-error').hidden, true);
    assert.match(p.elements.get('status').textContent, /saved|збережено/);
    await p.elements.get('nav-back').dispatch('click'); await p.drain();
  }
});

test('a failed settings save cannot be hidden by the previous success timer', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup();
  await p.elements.get('open-settings').dispatch('click');
  p.elements.get('auto-close-popups').checked = false;
  await p.elements.get('auto-close-popups').dispatch('change'); await p.drain();
  t.mock.timers.tick(1000);
  p.chrome.storage.local.set = async () => { throw Error('Storage unavailable'); };
  p.elements.get('auto-refresh-minutes').value = '42';
  await p.elements.get('auto-refresh-minutes').dispatch('change'); await p.drain();
  t.mock.timers.tick(5000); await p.drain();
  assert.equal(p.elements.get('settings-save-error').hidden, false);
  assert.equal(p.elements.get('status').textContent, '');
});

test('invalid settings values use the warnings attached to their own fields', async () => {
  const p = await popup();
  await p.elements.get('open-settings').dispatch('click');
  for (const [field, value, message] of [
    ['auto-refresh-minutes', '1.5', 'Вкажіть ціле число від 1 до 1440 хвилин.'],
    ['archive-retention-days', '0', 'Введіть цілу кількість днів, не меншу за 1.']
  ]) {
    p.elements.get(field).value = value;
    await p.elements.get(field).dispatch('change'); await p.drain();
    assert.equal(p.elements.get(field + '-issue').hidden, false);
    assert.equal(p.elements.get(field + '-issue').textContent, message);
    assert.equal(p.elements.get('status').textContent, '');
    assert.equal(p.elements.get('settings-save-error').hidden, true);
  }
});

test('settings can retry a save even if reading the previous preference also fails', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup();
  await p.elements.get('open-settings').dispatch('click');
  const read = p.chrome.storage.local.get;
  const write = p.chrome.storage.local.set;
  p.chrome.storage.local.get = async () => { throw Error('Storage unavailable'); };
  p.chrome.storage.local.set = async () => { throw Error('Storage unavailable'); };
  p.elements.get('auto-refresh-minutes').value = '42';
  await p.elements.get('auto-refresh-minutes').dispatch('change'); await p.drain();
  assert.equal(p.elements.get('settings-save-error').hidden, false);
  p.chrome.storage.local.get = read;
  p.chrome.storage.local.set = write;
  await p.elements.get('retry-settings-save').dispatch('click'); await p.drain();
  assert.equal(p.data.autoRefreshMinutes, 42);
  await p.elements.get('nav-back').dispatch('click'); await p.drain();
});

test('failed archive opening stays in settings, and background reading failures need no archive navigation', async () => {
  const p = await popup();
  await p.elements.get('open-settings').dispatch('click');
  p.chrome.storage.local.get = async () => { throw Error('Storage unavailable'); };
  await p.elements.get('open-archives').dispatch('click'); await p.drain();
  assert.equal(p.elements.get('settings-view').hidden, false);
  assert.equal(p.elements.get('archives-view').hidden, true);
  assert.equal(p.elements.get('status').textContent, 'Не вдалося прочитати архів графіків.');
  assert.equal(p.elements.get('status').parentElement, p.elements.get('settings-feedback'));
  assert.equal(p.elements.get('status').dataset.inline, 'true');
  assert.equal(p.elements.get('status').dataset.tone, 'error');
  p.storageChanged({ scheduleData: { newValue: {} } }, 'local'); await p.drain();
  assert.equal(p.elements.get('settings-view').hidden, false);
  assert.equal(p.elements.get('status').textContent, 'Не вдалося оновити графіки. Спробуйте відкрити розширення ще раз.');
  assert.equal(p.elements.get('status').parentElement, p.elements.get('settings-feedback'));
});


test('archive deletion success appears in the archive feedback and disappears after three seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup();
  await p.elements.get('open-settings').dispatch('click');
  await p.elements.get('open-archives').dispatch('click'); await p.drain();
  await p.elements.get('archive-list').children[0].children[1].children[2].children[0].dispatch('click');
  await p.elements.get('confirm-archive-delete').dispatch('click'); await p.drain();
  const notice = p.elements.get('status');
  assert.equal(notice.textContent, 'Архів графіків видалено.');
  assert.equal(notice.parentElement, p.elements.get('archives-feedback'));
  assert.equal(notice.dataset.inline, 'true');
  assert.equal(notice.dataset.tone, 'neutral');
  t.mock.timers.tick(1000);
  p.storageChanged({ scheduleData: { newValue: p.data.scheduleData } }, 'local'); await p.drain();
  t.mock.timers.tick(1999); await p.drain();
  assert.equal(notice.textContent, 'Архів графіків видалено.');
  t.mock.timers.tick(1); await p.drain();
  assert.equal(notice.textContent, '');
});

test('archive deletion and refresh failures use inline error feedback and survive an older success timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup();
  await p.elements.get('open-settings').dispatch('click');
  await p.elements.get('open-archives').dispatch('click'); await p.drain();
  await p.elements.get('archive-list').children[0].children[1].children[2].children[0].dispatch('click');
  const write = p.chrome.storage.local.set;
  p.chrome.storage.local.set = async () => { throw Error('Storage unavailable'); };
  await p.elements.get('confirm-archive-delete').dispatch('click'); await p.drain();
  const notice = p.elements.get('status');
  assert.equal(notice.textContent, 'Не вдалося видалити архів. Спробуйте ще раз.');
  assert.equal(notice.parentElement, p.elements.get('archive-delete-feedback'));
  assert.equal(notice.dataset.inline, 'true');
  assert.equal(notice.dataset.tone, 'error');
  p.chrome.storage.local.set = write;
  await p.elements.get('confirm-archive-delete').dispatch('click'); await p.drain();
  t.mock.timers.tick(1000);
  p.chrome.storage.local.get = async () => { throw Error('Storage unavailable'); };
  p.storageChanged({ scheduleData: { newValue: {} } }, 'local'); await p.drain();
  assert.equal(notice.parentElement, p.elements.get('archives-feedback'));
  assert.equal(notice.dataset.inline, 'true');
  assert.equal(notice.dataset.tone, 'error');
  t.mock.timers.tick(5000); await p.drain();
  assert.equal(notice.textContent, 'Не вдалося оновити графіки. Спробуйте відкрити розширення ще раз.');
});


test('popup offer save failures appear inline above its buttons for both choices', async () => {
  for (const button of ['accept-popup-offer', 'dismiss-popup-offer']) {
    const p = await popup({ popupOffer: true });
    assert.equal(p.elements.get('popup-offer-view').hidden, false);
    p.chrome.storage.local.set = async () => { throw Error('Storage unavailable'); };
    await p.elements.get(button).dispatch('click'); await p.drain();
    const notice = p.elements.get('status');
    assert.equal(notice.parentElement, p.elements.get('popup-offer-feedback'));
    assert.equal(notice.dataset.inline, 'true');
    assert.equal(notice.dataset.tone, 'error');
    assert.match(notice.textContent, /Не вдалося зберегти/);
    assert.equal(p.elements.get('popup-offer-view').hidden, false);
  }
});

test('successful address deletion feedback disappears after three seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await popup();
  const visit = element => [element, ...element.children.flatMap(visit)];
  visit(p.elements.get('address-list')).find(element => element.className === 'edit-address').dispatch('click');
  p.document.body.children.find(element => element.className === 'address-menu').children.at(-1).dispatch('click');
  await p.elements.get('confirm-delete').dispatch('click'); await p.drain();
  const notice = p.elements.get('status');
  assert.equal(p.elements.get('home-view').hidden, false);
  assert.equal(notice.textContent, 'Адресу видалено. Архіви черг збережено.');
  assert.equal(notice.parentElement, p.elements.get('home-feedback'));
  t.mock.timers.tick(2999); await p.drain();
  assert.equal(notice.textContent, 'Адресу видалено. Архіви черг збережено.');
  t.mock.timers.tick(1); await p.drain();
  assert.equal(notice.textContent, '');
});


test('viewing closes the popup only after navigation has started successfully', async () => {
  const p = await popup();
  let release;
  p.chrome.runtime.sendMessage = () => new Promise(resolve => { release = resolve; });
  const viewing = addressCards(p)[0].children[0].children[1].children[0].dispatch('click');
  await p.drain();
  assert.equal(p.closed, false);
  assert.equal(addressNotices(p)[0].textContent, 'Відкриття графіка…');
  release({ ok: true }); await viewing; await p.drain();
  assert.equal(p.closed, true);
});

test('failed viewing keeps the popup open and shows the address error', async () => {
  const p = await popup({ navigationError: true });
  await addressCards(p)[0].children[0].children[1].children[0].dispatch('click'); await p.drain();
  assert.equal(p.closed, false);
  const notice = addressNotices(p)[0];
  assert.equal(notice.dataset.addressId, 'fixture');
  assert.equal(notice.textContent, 'Не вдалося відкрити графік. Спробуйте ще раз.');
  assert.equal(notice.dataset.tone, 'error');
});


for (const viewScope of ['region', 'city']) {
  test(`the ${viewScope} link requests scoped viewing and closes the popup`, async () => {
    const p = await popup({ unavailable: true });
    const info = addressCards(p)[0].children[0];
    const control = viewScope === 'region' ? p.elements.get('address-list').children[0].children[0].children[0] :
      info.children[0].children[viewScope === 'city' ? 0 : 2];
    assert.ok(control.className.includes('address-component-view'));
    await control.dispatch('click'); await p.drain();
    assert.equal(p.navigation.length, 1);
    assert.equal(p.navigation[0].type, 'view-address');
    assert.equal(p.navigation[0].addressId, 'fixture');
    assert.equal(p.navigation[0].viewScope, viewScope);
    assert.equal(p.closed, true);
  });
}

test('the displayed archive queue is plain text without a viewing action', async () => {
  const p = await popup({ unavailable: true });
  p.data.scheduleData = fixtureState([{ id: 'fixture', region: 'krem', city: 'Обухів', street: 'Миру', house: '17', queue: '5.2',
    schedules: { '2026-11-18': { date: '2026-11-18', queue: '2.1', lines: [[[60, 120]]] } } }]);
  p.storageChanged({ scheduleData: { newValue: structuredClone(p.data.scheduleData) } }, 'local');
  await p.drain();
  await p.elements.get('date-previous').dispatch('click'); await p.drain();
  const queue = addressCards(p)[0].children[0].children[0].children[1];
  assert.equal(queue.textContent, ', черга 2.1');
  assert.equal(queue.className, 'address-queue');
  assert.equal(queue.events.has('click'), false);
  await queue.dispatch('click'); await p.drain();
  assert.equal(p.navigation.length, 0);
  assert.equal(p.closed, false);
});


for (const [uiLocale, title, suffix, anchor] of [['uk', 'Довідка', '.uk', 'як-користуватися'], ['en', 'Help', '', 'how-to-use']]) {
  test(`help shows the installed version and localized documentation, then returns home (${uiLocale})`, async () => {
    const p = await popup({ unavailable: true, uiLocale });
    await p.elements.get('open-help').dispatch('click'); await p.drain();
    assert.equal(p.elements.get('help-view').hidden, false);
    assert.equal(p.elements.get('home-view').hidden, true);
    assert.equal(p.elements.get('screen-title').textContent, title);
    const project = p.elements.get('help-project').children;
    assert.ok(project.includes(p.elements.get('help-source-link')));
    assert.ok(project.includes(p.elements.get('help-developer-link')));
    assert.ok(project.some(part => part.textContent.includes('MIT')));
    assert.equal(p.elements.get('help-source-link').textContent, uiLocale === 'uk' ? 'відкритим кодом' : 'open source');
    assert.equal(p.elements.get('help-developer-link').textContent, uiLocale === 'uk' ? 'Юрій Апостол' : 'Yuriy Apostol');
    const version = JSON.parse(readFileSync(require.resolve('../manifest.json'), 'utf8')).version;
    assert.ok(p.elements.get('header-brand').textContent.includes(version));
    if (uiLocale === 'uk') assert.equal(p.elements.get('header-brand').textContent, `UA Shutdowns: DTEK. Версія: ${version}`);
    assert.equal(p.elements.get('help-guide-link').href, `https://github.com/yuriyapostol/ua-shutdowns/blob/main/README${suffix}.md#${anchor}`);
    assert.equal(p.elements.get('help-privacy-link').href, `https://github.com/yuriyapostol/ua-shutdowns/blob/main/PRIVACY${suffix}.md`);
    assert.equal(p.elements.get('help-changelog-link').href, `https://github.com/yuriyapostol/ua-shutdowns/blob/main/CHANGELOG${suffix}.md`);
    assert.equal(p.elements.get('nav-back').hidden, false);
    assert.equal(p.navigation.length, 0);
    await p.elements.get('nav-back').dispatch('click'); await p.drain();
    assert.equal(p.elements.get('help-view').hidden, true);
    assert.equal(p.elements.get('header-brand').textContent, 'UA Shutdowns: DTEK');
    assert.equal(p.elements.get('home-view').hidden, false);
  });
}
