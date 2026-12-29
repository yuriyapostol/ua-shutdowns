const { fixtureState } = require('./storage-fixture.cjs');
const { i18nFixtureSource } = require('./i18n-fixture.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(require.resolve('../background.js'), 'utf8');
const sites = readFileSync(require.resolve('../dtek-sites.js'), 'utf8');
const schedule = readFileSync(require.resolve('../dtek-schedule.js'), 'utf8');
const settings = readFileSync(require.resolve('../address-identity.js'), 'utf8') + '\n' + readFileSync(require.resolve('../address-settings.js'), 'utf8');
const setupSource = readFileSync(require.resolve('../address-setup.js'), 'utf8');
const navigation = readFileSync(require.resolve('../address-navigation.js'), 'utf8');
const url = 'https://www.dtek-krem.com.ua/ua/shutdowns';
const sender = { frameId: 0, url, tab: { id: 7 } };

test('stores the newest DTEK schedule status separately for each region', async () => {
  const p = setup();
  const notice = { type: 'dtek-schedule-status', status: 'emergency', observedAt: 100 };
  assert.equal((await p.send(sender, notice)).ok, true);
  await p.send({ ...sender, url: url.replace('-krem', '-kem') }, { ...notice, status: 'regular' });
  await p.send(sender, { ...notice, status: 'regular', observedAt: 99 });
  assert.deepEqual(p.data['dtek-schedule-status:krem'], { status: 'emergency', observedAt: 100 });
  assert.deepEqual(p.data['dtek-schedule-status:kem'], { status: 'regular', observedAt: 100 });
  assert.equal(await p.send({ ...sender, frameId: 1 }, { ...notice, status: 'regular', observedAt: 101 }), null);
  assert.equal(p.data['dtek-schedule-status:krem'].status, 'emergency');
  await p.send(sender, { ...notice, status: 'regular', observedAt: 102 });
  assert.equal(p.data['dtek-schedule-status:krem'].status, 'regular');
});

test('refresh status belongs to its document and ignores completion from an older attempt', async () => {
  const p = setup();
  p.sessionData['address-for-tab:7'] = { id: 'fixture', region: 'krem', pageToken: 'page' };
  const state = { type: 'address-refresh-state', addressId: 'fixture', pageToken: 'page', refreshToken: 'first', loading: true };
  assert.equal((await p.send(sender, state)).ok, true);
  assert.equal(p.sessionData['address-loading:7'].id, 'fixture');
  await p.send(sender, { ...state, refreshToken: 'second' });
  await p.send(sender, { ...state, loading: false });
  assert.equal(p.sessionData['address-loading:7'].refreshToken, 'second');
  assert.equal((await p.send(sender, { ...state, pageToken: 'old' })).ok, false);
  await p.send(sender, { ...state, refreshToken: 'second', loading: false });
  assert.equal(p.sessionData['address-loading:7'], undefined);
});

function setup(initial = {}, options = {}) {
  const data = structuredClone(initial);
  if (data.addresses) { data.scheduleData = fixtureState(data.addresses); delete data.addresses; }
  const sessionData = {};
  const calls = [];
  const warnings = [];
  let listener;
  let workerContext;
  const pageState = { owner: true, busy: false, editing: false, visible: false,
    fields: options.automatic?.address, pageToken: 'initial-page' };
  const chrome = {
    storage: { local: {
      async get() { return structuredClone(data); },
      async set(value) { Object.assign(data, structuredClone(value)); }
    }, session: {
      async get() { return structuredClone(sessionData); },
      async set(value) { Object.assign(sessionData, structuredClone(value)); },
      async remove(key) { delete sessionData[key]; }
    } },
    runtime: { async sendMessage(message) { assert.equal(message.type, 'refresh-popup-notice'); if (options.popupOpen) return { ok: true }; throw new Error('Popup is not open'); }, id: 'fixture', getURL: path => 'chrome-extension://fixture/' + path,
      onMessage: { addListener(fn) { listener = fn; } } },
    tabs: { async sendMessage(id, message) {
      if (message.type === 'read-address-page' && options.disconnected) throw Error('Receiving end does not exist');
      if (options.automatic && message.type === 'auto-refresh-state') return structuredClone(pageState);
      if (options.automatic && message.type === 'auto-refresh-address') {
        calls.push({ automatic: message.address.id });
        const saved = await new Promise(resolve => listener({ type: 'save-address-queue', address: message.address,
          queue: '4.2', schedules: [{ date: '2026-11-29', lines: [[[60, 120]]] }] }, sender, resolve));
        if (saved.ok) pageState.fields = structuredClone(message.address);
        return saved;
      }
      if (message.type === 'view-address-page' && options.onView) return options.onView(message);
      if (message.type === 'capture-address-schedule') {
        calls.push({ capture: id, addressId: message.address.id, pageToken: message.pageToken });
        return options.capture || { ok: true, queue: '4.2', schedules: [{ date: '2026-11-15', lines: [[]] }] };
      }
      return { ok: true, pageToken: 'old-document' };
    }, onRemoved: { addListener(fn) { chrome.onRemoved = fn; } },
      async get(id) { assert.equal(id, 7); return { id, windowId: 3, url, active: options.active !== false }; },
      async query() { return [{ id: 7, windowId: 3, url }]; },
      async update(id, details) { calls.push({ id, ...details }); },
      async reload(id) {
        calls.push({ reload: id });
        if (options.automatic) pageState.pageToken += ':reloaded';
        await options.onReload?.(pageState.pageToken);
      }
    },
    windows: { async update(id, options) { calls.push({ windowId: id, ...options }); }, async get(id) { assert.equal(id, 3); return { focused: options.focused !== false }; } },
    action: { async openPopup(details) {
      if (options.fail) throw new Error('Popup blocked');
      calls.push(details.windowId);
    } }
  };
  if (options.automatic) {
    const alarms = new Map();
    chrome.alarms = { onAlarm: { addListener() {} },
      async get(name) { return alarms.get(name); }, async clear(name) { alarms.delete(name); },
      async create(name, details) { alarms.set(name, { name, ...details }); } };
    chrome.storage.onChanged = { addListener() {} };
    chrome.runtime.onStartup = chrome.runtime.onInstalled = { addListener() {} };
    chrome.tabs.onActivated = chrome.tabs.onUpdated = { addListener() {} };
  }
  function startWorker() {
    const context = vm.createContext({ chrome, URL, URLSearchParams, setTimeout, clearTimeout, crypto: require('node:crypto').webcrypto,
      console: { warn: (...args) => warnings.push(args) } });
    context.importScripts = () => vm.runInContext(i18nFixtureSource() + '\n' + sites + '\n' + schedule + '\n' + settings + '\n' + navigation + '\n' + setupSource + '\n' + readFileSync(require.resolve('../auto-refresh.js'), 'utf8'), context);
    vm.runInContext(source, context);
    workerContext = context;
  }
  startWorker();
  return { data, sessionData, calls, warnings, options,
    removeTab: tabId => chrome.onRemoved(tabId),
    restart: startWorker,
    refresh: () => vm.runInContext('AutoRefresh.run()', workerContext),
    send(from = sender, message = { type: 'popup-detected' }) {
      return new Promise(resolve => {
        if (listener(message, from, resolve) !== true) resolve(null);
      });
    }
  };
}

test('opens the existing action popup in the detecting tab window', async () => {
  const p = setup();
  assert.equal((await p.send()).ok, true);
  assert.deepEqual(p.calls, [3]);
  assert.equal(p.data.popupOfferPending, true);
  assert.equal(p.data.popupOfferAutoOpened, true);
});

test('concurrent detections and service worker restarts do not reopen the same offer', async () => {
  const p = setup();
  await Promise.all([p.send(), p.send(), p.send()]);
  assert.deepEqual(p.calls, [3]);
  p.restart();
  await p.send();
  assert.deepEqual(p.calls, [3]);
});

test('does not open when closing is enabled or refusal is less than a month old', async () => {
  for (const initial of [{ autoClosePopups: true }, { popupOfferDismissedAt: Date.now() },
    { popupOfferPending: true, popupOfferDismissedAt: Date.now() }]) {
    const p = setup(initial);
    await p.send();
    assert.deepEqual(p.calls, []);
  }
});

test('opens a new offer after the cooldown, even if an earlier offer was opened', async () => {
  const p = setup({ popupOfferPending: false, popupOfferAutoOpened: true,
    popupOfferDismissedAt: Date.now() - 31 * 24 * 60 * 60 * 1000 });
  await p.send();
  assert.deepEqual(p.calls, [3]);
});

test('waits for an active tab in a focused window', async () => {
  for (const options of [{ active: false }, { focused: false }]) {
    const p = setup({}, options);
    await p.send();
    assert.deepEqual(p.calls, []);
    assert.equal(p.data.popupOfferPending, undefined);
    options.active = options.focused = true;
    await p.send();
    assert.deepEqual(p.calls, [3]);
  }
});

test('keeps the offer pending and allows retry if Chrome rejects opening it', async () => {
  const p = setup({}, { fail: true });
  assert.equal((await p.send()).ok, false);
  assert.equal(p.data.popupOfferPending, true);
  assert.equal(p.data.popupOfferAutoOpened, false);
  assert.equal(p.warnings.length, 1);
  p.options.fail = false;
  await p.send();
  assert.deepEqual(p.calls, [3]);
});

test('ignores unsupported senders, subframes and unrelated messages', async () => {
  const p = setup();
  for (const from of [{ ...sender, frameId: 1 }, { ...sender, tab: undefined },
    { ...sender, url: 'https://www.dtek-krem.com.ua.evil.example/ua/shutdowns' },
    { ...sender, url: 'https://www.dtek-krem.com.ua/other-page' }]) {
    assert.equal(await p.send(from), null);
  }
  assert.equal(await p.send(sender, { type: 'unrelated' }), null);
  assert.deepEqual(p.calls, []);
  assert.equal(p.data.popupOfferPending, undefined);
});

const savedAddresses = [
  { id: 'first', revision: 1, region: 'krem', city: 'Обухів', street: 'Миру', house: '17' },
  { id: 'second', revision: 1, region: 'krem', city: 'Обухів', street: 'Миру', house: '23' }
];
const popupSender = { url: 'chrome-extension://fixture/popup.html' };

test('opens the saved address from the popup and serves its selection after worker restart', async () => {
  const p = setup({ addresses: savedAddresses });
  const response = await p.send(popupSender, { type: 'open-address', addressId: 'second' });
  assert.equal(response.ok, true);
  assert.deepEqual(p.calls, [{ reload: 7 }]);
  p.restart();
  const oldPage = await p.send(sender, { type: 'get-page-address', pageToken: 'old-document' });
  assert.equal(oldPage.takeOwnership, false);
  const selected = await p.send(sender, { type: 'get-page-address', pageToken: 'new-document' });
  assert.equal(selected.takeOwnership, true);
  assert.equal((await p.send(sender, { type: 'get-page-address', pageToken: 'later-document' })).takeOwnership, false);
  assert.equal(selected.ok, true);
  assert.equal(selected.address.id, 'second');
  assert.equal(selected.address.house, '23');
});

test('page address requests use the sender tab rather than an ID supplied in the message', async () => {
  const p = setup({ addresses: savedAddresses });
  p.sessionData['address-for-tab:7'] = { id: 'second', revision: 1, region: 'krem' };
  const otherTab = { ...sender, tab: { id: 8 } };
  const response = await p.send(otherTab, { type: 'get-page-address', tabId: 7 });
  assert.equal(response.address.id, 'first');
  assert.equal((await p.send(sender, { type: 'get-page-address' })).address.id, 'second');
});

test('closed tab selections are removed without touching another tab', async () => {
  const p = setup();
  p.sessionData['address-for-tab:7'] = { id: 'first', revision: 1, region: 'krem' };
  p.sessionData['address-for-tab:8'] = { id: 'second', revision: 1, region: 'krem' };
  p.removeTab(7);
  await Promise.resolve();
  assert.equal(p.sessionData['address-for-tab:7'], undefined);
  assert.equal(p.sessionData['address-for-tab:8'].id, 'second');
});

test('content scripts cannot request address navigation and deleted addresses fail safely', async () => {
  const p = setup({ addresses: savedAddresses });
  assert.equal(await p.send(sender, { type: 'open-address', addressId: 'second' }), null);
  assert.equal((await p.send(popupSender, { type: 'open-address', addressId: 'deleted' })).ok, false);
  assert.deepEqual(p.calls, []);
});

test('legacy migration and a new address selection cannot overwrite each other', async () => {
  const p = setup({ addresses: savedAddresses });
  await Promise.all([
    p.send(sender, { type: 'get-page-address', legacyAddressId: 'first' }),
    p.send(popupSender, { type: 'open-address', addressId: 'second' })
  ]);
  assert.equal((await p.send(sender, { type: 'get-page-address' })).address.id, 'second');
});

test('saves the detected queue only for the selected unchanged address', async () => {
  const p = setup({ addresses: savedAddresses });
  p.sessionData['address-for-tab:7'] = { id: 'second', revision: 1, region: 'krem' };
  assert.equal((await p.send(sender, { type: 'save-address-queue', address: savedAddresses[0], queue: '1.1' })).ok, false);
  const schedule = { date: '2026-11-15', lines: [[[150, 780]]] };
  assert.equal((await p.send(sender, { type: 'save-address-queue', address: savedAddresses[1], queue: '4.2', schedule })).ok, true);
  const updated = (await p.send(sender, { type: 'get-page-address' })).address;
  assert.equal(updated.queue, '4.2');
  const archived = Object.values(p.data.scheduleData.archives).find(item => item.queue === '4.2');
  assert.deepEqual(JSON.parse(JSON.stringify(updated.schedules[schedule.date])), { ...schedule, queue: '4.2', observedAt: archived.days[schedule.date][0].observedAt });
  assert.equal(p.data.scheduleData.addresses[1].schedules, undefined);
  assert.equal(p.data.scheduleData.addresses[0].queue, '');
});

test('background errors use the saved interface language even after a worker restart', async () => {
  const p = setup({ interfaceLanguage: 'en' });
  const popupSender = { url: 'chrome-extension://fixture/popup.html' };
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await p.send(popupSender, { type: 'open-address', addressId: 'missing' });
    assert.equal(result.ok, false);
    assert.match(result.error, /already been deleted/);
    p.restart();
  }
});

test('regional setup serves an incomplete draft instead of a saved address and reopens its form once', async () => {
  const p = setup({ addresses: savedAddresses });
  const fields = { region: 'krem', city: '', street: '', house: '' };
  const opened = await p.send(popupSender, { type: 'open-address-setup', fields });
  assert.equal(opened.ok, true);
  const response = await p.send(sender, { type: 'get-page-address', pageToken: 'new-document' });
  assert.deepEqual(response.draft, fields);
  assert.equal(response.address, undefined);
  assert.equal(response.takeOwnership, true);
  await p.send(sender, { type: 'address-setup-ready' });
  await p.send(sender, { type: 'address-setup-ready' });
  assert.deepEqual(p.calls, [{ reload: 7 }, 3]);
});

test('restoring a disconnected existing DTEK page reloads that tab and preserves editing fields', async () => {
  const p = setup({ addresses: savedAddresses }, { disconnected: true });
  const fields = { ...savedAddresses[0], house: '18' };
  const result = await p.send(popupSender, { type: 'restore-address-page', tabId: 7, fields, editingId: 'first', editingRevision: 1 });
  assert.equal(result.ok, true);
  assert.equal(result.reloading, true);
  assert.deepEqual(p.calls, [{ reload: 7 }]);
  assert.equal(p.sessionData['address-add-draft'].fields.house, '18');
  assert.equal(p.sessionData['address-add-draft'].editingId, 'first');
  assert.equal(p.sessionData['address-add-draft'].tabId, 7);
  assert.equal(p.data.scheduleData.addresses[0].house, savedAddresses[0].house);
});

test('restoring a responsive page avoids reload, and a wrong region cannot be restored', async () => {
  const p = setup({ addresses: savedAddresses });
  const fields = savedAddresses[0];
  const result = await p.send(popupSender, { type: 'restore-address-page', tabId: 7, fields });
  assert.equal(result.page.ok, true);
  assert.deepEqual(p.calls, []);
  const rejected = await p.send(popupSender, { type: 'restore-address-page', tabId: 7, fields: { ...fields, region: 'oem' } });
  assert.equal(rejected.ok, false);
  assert.deepEqual(p.calls, []);
});

test('opening a saved address discards an unfinished addition so it cannot shadow the selection', async () => {
  const p = setup({ addresses: savedAddresses });
  p.sessionData['address-add-draft'] = { fields: { region: 'krem', city: '', street: '', house: '' }, tabId: 7, resume: true };
  await p.send(popupSender, { type: 'open-address', addressId: 'second' });
  assert.equal(p.sessionData['address-add-draft'], undefined);
  assert.equal((await p.send(sender, { type: 'get-page-address', pageToken: 'next' })).address.id, 'second');
});

for (const type of ['capture-new-address', 'capture-saved-address']) {
test(`${type} binds the existing document and confirms its queue and schedule without navigation`, async () => {
  const p = setup({ addresses: savedAddresses });
  p.sessionData['address-for-tab:7'] = { id: 'first', region: 'krem' };
  const result = await p.send(popupSender, { type, addressId: 'second', tabId: 7, pageToken: 'same-document' });
  assert.equal(result.ok, true); assert.equal(result.captured, true);
  assert.deepEqual(p.calls, [{ capture: 7, addressId: 'second', pageToken: 'same-document' }]);
  assert.equal(p.sessionData['address-for-tab:7'].id, 'second');
  const selected = await p.send(sender, { type: 'get-page-address' });
  assert.equal(selected.address.queue, '4.2');
  assert.equal(selected.address.queueVerified, true);
  assert.deepEqual(selected.address.schedules['2026-11-15'].lines, [[]]);
});
}

test('a failed capture restores the tab selection and stores no schedule', async () => {
  const p = setup({ addresses: savedAddresses }, { capture: { ok: false } });
  p.sessionData['address-for-tab:7'] = { id: 'first', region: 'krem' };
  const result = await p.send(popupSender, { type: 'capture-new-address', addressId: 'second', tabId: 7, pageToken: 'changed-document' });
  assert.equal(result.captured, false);
  assert.equal(p.sessionData['address-for-tab:7'].id, 'first');
  assert.equal(p.data.scheduleData.addresses[1].queue, '');
});

test('schedule readiness after adding an address reopens the list once, including after worker restart', async () => {
  const p = setup({ addresses: savedAddresses });
  await p.send(popupSender, { type: 'open-address', addressId: 'second', showAddresses: true });
  p.restart();
  const selected = await p.send(sender, { type: 'get-page-address', pageToken: 'new-document' });
  assert.equal(selected.showAddresses, true);
  assert.equal((await p.send(sender, { type: 'address-schedule-ready', addressId: 'first' })).ok, false);
  assert.equal((await p.send(sender, { type: 'address-schedule-ready', addressId: 'second' })).ok, true);
  assert.equal((await p.send(sender, { type: 'address-schedule-ready', addressId: 'second' })).ok, false);
  assert.deepEqual(p.calls, [{ reload: 7 }, 3]);
});

test('returning to the list does not interrupt a background tab', async () => {
  const p = setup({ addresses: savedAddresses }, { active: false });
  await p.send(popupSender, { type: 'open-address', addressId: 'second', showAddresses: true });
  await p.send(sender, { type: 'address-schedule-ready', addressId: 'second' });
  assert.deepEqual(p.calls, [{ reload: 7 }]);
});

test('automatic refresh can await schedule saves through the worker without blocking its navigation queue', async () => {
  const p = setup({ addresses: savedAddresses, autoRefreshMinutes: 15 }, { automatic: { address: savedAddresses[0] } });
  let timer;
  try {
    await Promise.race([p.refresh(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Worker deadlock')), 1000); })]);
  } finally { clearTimeout(timer); }
  assert.deepEqual(p.calls, [{ reload: 7 }, { automatic: 'first' }, { reload: 7 }, { automatic: 'second' }]);
  assert.equal(p.sessionData['automatic-refresh:7'], undefined);
  assert.equal(p.sessionData['address-for-tab:7'].id, 'second');
  assert.ok(p.data.scheduleData.addresses.every(address => address.queue === '4.2'));
  assert.deepEqual(p.warnings, []);
});

test('automatic refresh delivers each queued address once, then manual reload uses the first', async () => {
  const p = setup({ addresses: savedAddresses, autoRefreshMinutes: 15 }, { automatic: { address: savedAddresses[0] } });
  const selected = [];
  p.options.onReload = async pageToken => {
    const response = await p.send(sender, { type: 'get-page-address', pageToken });
    selected.push(response.address.id);
    assert.equal(response.automatic, true);
    assert.equal(response.takeOwnership, true);
  };
  await p.refresh();
  assert.deepEqual(selected, ['first', 'second']);
  const reloaded = await p.send(sender, { type: 'get-page-address', pageToken: 'manual-reload' });
  assert.equal(reloaded.address.id, 'first');
  assert.equal(reloaded.automatic, false);
});

test('new documents receive automatic selection mode only for their queued address', async () => {
  const p = setup({ addresses: savedAddresses });
  p.sessionData['address-for-tab:7'] = { id: 'first', region: 'krem' };
  p.sessionData['automatic-refresh:7'] = { version: 3, region: 'krem', remaining: ['first', 'second'] };
  assert.equal((await p.send(sender, { type: 'get-page-address', pageToken: 'new-document' })).automatic, true);
  p.sessionData['automatic-refresh:7'].remaining = ['second'];
  assert.equal((await p.send(sender, { type: 'get-page-address', pageToken: 'new-document' })).automatic, false);
});

test('missing-field reports persist only for the selected current address revision', async () => {
  const p = setup({ addresses: savedAddresses });
  const address = (await p.send(sender, { type: 'get-page-address' })).address;
  assert.equal((await p.send(sender, { type: 'address-selection-result', address, missingField: 'house' })).ok, true);
  assert.equal(p.data.addressLookupResults[address.id].field, 'house');
  assert.equal((await p.send(sender, { type: 'address-selection-result', address: { ...address, revision: address.revision + 1 }, missingField: 'city' })).ok, false);
  assert.equal(p.data.addressLookupResults[address.id].field, 'house');
  assert.equal((await p.send(sender, { type: 'address-selection-result', address, missingField: null })).ok, true);
  assert.deepEqual(p.data.addressLookupResults, {});
});

test('initial draft selection reports survive reopening without affecting saved addresses', async () => {
  const p = setup({ addresses: savedAddresses });
  const fields = { region: 'krem', city: 'Обухів', street: 'Каштанова', house: '20' };
  p.sessionData['address-add-draft'] = { fields, tabId: 7, resume: true };
  assert.equal((await p.send(sender, { type: 'address-selection-result', fields, missingField: 'street' })).ok, true);
  assert.equal(p.sessionData['address-add-draft'].lookupIssue.field, 'street');
  assert.equal(p.data.addressLookupResults, undefined);
});


test('a detection updates an open extension without reopening or replacing its screen', async () => {
  const p = setup({}, { popupOpen: true });
  assert.equal((await p.send()).ok, true);
  assert.deepEqual(p.calls, []);
  assert.equal(p.data.popupOfferPending, true);
  assert.equal(p.data.popupOfferAutoOpened, false);
});


test('Open on a refresh issue selects the DTEK tab and completes saving the requested address', async () => {
  const p = setup({ addresses: savedAddresses });
  p.sessionData['automatic-refresh:7'] = { version: 3, region: 'krem', remaining: ['second'] };
  p.sessionData['automatic-refresh-owned:7'] = true;
  assert.equal((await p.send(popupSender, { type: 'open-auto-refresh-address', addressId: 'second' })).ok, true);
  assert.deepEqual(p.calls, [{ id: 7, active: true }, { windowId: 3, focused: true }, { reload: 7 }, 3]);
  assert.equal(p.sessionData['automatic-refresh-owned:7'], undefined);
  const selected = await p.send(sender, { type: 'get-page-address', pageToken: 'new-document' });
  assert.equal(selected.address.id, 'second');
  assert.equal(selected.takeOwnership, true);
  const schedule = { date: '2026-12-05', lines: [[[150, 780]]] };
  assert.equal((await p.send(sender, { type: 'save-address-queue', address: selected.address, queue: '4.2', schedule })).ok, true);
  const archive = Object.values(p.data.scheduleData.archives).find(item => item.queue === '4.2');
  assert.deepEqual(archive.days[schedule.date][0].lines, schedule.lines);
});


test('a blocked action popup does not fail refresh recovery or lose the address selection', async () => {
  const p = setup({ addresses: savedAddresses }, { fail: true });
  const result = await p.send(popupSender, { type: 'open-auto-refresh-address', addressId: 'second' });
  assert.equal(result.ok, true);
  assert.equal((await p.send(sender, { type: 'get-page-address', pageToken: 'new-document' })).address.id, 'second');
  assert.equal(p.warnings.length, 1);
});

test('refresh recovery does not open the popup if the user has switched away', async () => {
  const p = setup({ addresses: savedAddresses }, { active: false });
  assert.equal((await p.send(popupSender, { type: 'open-auto-refresh-address', addressId: 'second' })).ok, true);
  assert.equal(p.calls.includes(3), false);
});


test('opening an editing form stages its identity and rejects an outdated revision', async () => {
  const p = setup({ addresses: savedAddresses });
  const fields = { region: 'krem', city: 'Обухів', street: 'Миру', house: '22' };
  assert.equal((await p.send(popupSender, { type: 'open-address-setup', fields, editingId: 'second', editingRevision: 1 })).ok, true);
  assert.equal(p.sessionData['address-add-draft'].editingId, 'second');
  const stored = JSON.stringify(p.sessionData['address-add-draft']);
  assert.equal((await p.send(popupSender, { type: 'open-address-setup', fields, editingId: 'second', editingRevision: 2 })).ok, false);
  assert.equal(JSON.stringify(p.sessionData['address-add-draft']), stored);
});


test('viewing an address activates its DTEK page without reopening the extension popup', async () => {
  const p = setup({ addresses: savedAddresses });
  assert.equal((await p.send(popupSender, { type: 'view-address', addressId: 'second' })).ok, true);
  assert.deepEqual(p.calls, [{ id: 7, active: true }, { windowId: 3, focused: true }]);
  const selected = await p.send(sender, { type: 'get-page-address', pageToken: 'new-document' });
  assert.equal(selected.address.id, 'first');
  assert.equal(selected.takeOwnership, false);
  assert.equal((await p.send(sender, { type: 'address-schedule-ready', addressId: 'second' })).ok, false);
  assert.equal(p.calls.includes(3), false);
  assert.equal(await p.send(sender, { type: 'view-address', addressId: 'second' }), null);
});

test('viewing a later address preserves saved order and reloads the first address after worker restart', async () => {
  const p = setup({ addresses: savedAddresses });
  const order = p.data.scheduleData.addresses.map(address => address.id);
  p.options.onView = async message => {
    assert.equal(message.address.id, 'second');
    const current = await p.send(sender, { type: 'get-page-address', pageToken: 'old-document' });
    assert.equal(current.address.id, 'second');
    assert.equal((await p.send(sender, { type: 'save-address-queue', address: current.address, queue: '4.2' })).ok, true);
    return { ok: true };
  };
  assert.equal((await p.send(popupSender, { type: 'view-address', addressId: 'second' })).ok, true);
  assert.deepEqual(p.data.scheduleData.addresses.map(address => address.id), order);
  p.restart();
  const reloaded = await p.send(sender, { type: 'get-page-address', pageToken: 'reloaded-document' });
  assert.equal(reloaded.address.id, 'first');
  assert.equal(reloaded.viewScope, undefined);
  assert.equal(reloaded.takeOwnership, false);
  assert.equal((await p.send(sender, { type: 'save-address-queue', address: reloaded.address, queue: '1.1' })).ok, true);
  assert.equal((await p.send(sender, { type: 'save-address-queue', address: savedAddresses[1], queue: '9.1' })).ok, false);
});

test('reloads ignore old tab selections and follow the current saved regional order', async () => {
  const p = setup({ addresses: savedAddresses });
  p.sessionData['address-for-tab:7'] = { id: 'second', region: 'krem', viewScope: 'city' };
  const firstLoad = await p.send(sender, { type: 'get-page-address', pageToken: 'first-load' });
  assert.equal(firstLoad.address.id, 'first');
  assert.equal(firstLoad.viewScope, undefined);
  p.data.scheduleData.addresses.reverse();
  assert.equal((await p.send(sender, { type: 'get-page-address', pageToken: 'first-load' })).address.id, 'first');
  assert.equal((await p.send(sender, { type: 'get-page-address', pageToken: 'next-load' })).address.id, 'second');
});

test('an explicit navigation selects its address once and later reloads return to the regional default', async () => {
  const p = setup({ addresses: savedAddresses });
  assert.equal((await p.send(popupSender, { type: 'open-address', addressId: 'second' })).ok, true);
  const opened = await p.send(sender, { type: 'get-page-address', pageToken: 'requested-document' });
  assert.equal(opened.address.id, 'second');
  assert.equal(opened.takeOwnership, true);
  p.restart();
  assert.equal((await p.send(sender, { type: 'get-page-address', pageToken: 'requested-document' })).address.id, 'second');
  assert.equal((await p.send(sender, { type: 'get-page-address', pageToken: 'manual-reload' })).address.id, 'first');
});

for (const viewScope of ['region', 'city', 'queue']) {
  test(`scoped ${viewScope} viewing forwards intent and lets the content script read worker state without deadlock`, async () => {
    const p = setup({ addresses: savedAddresses });
    let requested;
    p.options.onView = async message => {
      requested = message;
      const response = await p.send(sender, { type: 'get-page-address', pageToken: 'old-document' });
      assert.equal(response.viewScope, viewScope === 'region' ? undefined : viewScope);
      if (viewScope === 'queue') assert.equal(response.viewQueue, '4.2');
      return { ok: true };
    };
    const result = await p.send(popupSender, { type: 'view-address', addressId: 'second', viewScope, viewQueue: '4.2' });
    assert.equal(result.ok, true);
    assert.equal(requested.viewScope, viewScope);
    assert.equal(p.calls.includes(3), false);
    const reloaded = await p.send(sender, { type: 'get-page-address', pageToken: 'reloaded-document' });
    assert.equal(reloaded.address.id, 'first');
    assert.equal(reloaded.viewScope, undefined);
    assert.equal(reloaded.viewQueue, undefined);
  });
}

test('invalid view scopes and unknown queues never start navigation', async () => {
  const p = setup({ addresses: savedAddresses });
  for (const intent of [{ viewScope: 'unknown' }, { viewScope: 'queue', viewQueue: '' }, { viewScope: 'queue', viewQueue: 'oops' }]) {
    assert.equal((await p.send(popupSender, { type: 'view-address', addressId: 'second', ...intent })).ok, false);
  }
  assert.deepEqual(p.calls, []);
});

test('a queue selection failure is returned to the popup', async () => {
  const p = setup({ addresses: savedAddresses }, { onView: async () => ({ ok: false }) });
  assert.equal((await p.send(popupSender, { type: 'view-address', addressId: 'second', viewScope: 'queue', viewQueue: '4.2' })).ok, false);
});
