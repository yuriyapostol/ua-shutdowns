const { fixtureState } = require('./storage-fixture.cjs');
const { i18nFixtureSource } = require('./i18n-fixture.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const ownershipSource = readFileSync(require.resolve('../page-ownership.js'), 'utf8');
const source = readFileSync(require.resolve('../dtek-content-script.js'), 'utf8');
const sitesSource = readFileSync(require.resolve('../dtek-sites.js'), 'utf8');
const scheduleSource = readFileSync(require.resolve('../dtek-schedule.js'), 'utf8');
const settingsSource = readFileSync(require.resolve('../address-identity.js'), 'utf8') + '\n' + readFileSync(require.resolve('../address-settings.js'), 'utf8');

// A deterministic model of DTEK's substring autocomplete and dependent fields.
function page({ cities = ['м. Обухів'], streets = ['вул. Миру'],
  houses = ['17А'], delay = 0, houseListDelay = 0, listState = 'ready', readyAt = 0, limit = Infinity, storageDelay = 0, storageError = false,
  hostname = 'www.dtek-krem.com.ua', fragment = '', savedAddresses, selectedId = null, queue = 'GPV1.1',
  preferredOwner = null, navigationIntent = false, automaticNavigation = false, showAddresses = false, watch = false, scheduleDays = [], rootReady = true, saveDelay = 0, failFirstSave = false,
  initialFields = null, clearDependentFields = false, houseQueues = null, inputQueueAttribute = true, viewScope = null, viewQueue = '',
  emergencyNotice = false,
  address = { city: 'Обухів', street: 'Миру', house: '17 А' } } = {}) {
  let now = watch ? Date.UTC(2026, 10, 15, 12) : 0;
  let houseChoicesReadyAt = Infinity;
  let timerId = 0;
  const timers = new Map();
  const listeners = new Map();
  const lists = new Map();
  const clicks = [];
  const searches = [];
  const warnings = [];
  const messages = [];
  const controls = [];
  const lifecycle = new Map();
  const windowListeners = new Map();
  const observers = [];
  const receivers = new Set();
  let scheduleRoot = rootReady ? { id: 'discon-fact' } : null;
  const body = {};
  let saveCount = 0;
  const location = { hostname, href: `https://${hostname}/ua/shutdowns${fragment}` };
  const history = { state: { fixture: true }, replaceState(state, _title, url) {
    assert.equal(state, this.state);
    location.href = url;
  } };
  const ids = ['city', 'street', 'house_num'];
  const isKyiv = /^(www\.)?dtek-kem\.com\.ua$/.test(hostname);
  const choices = [cities, streets, houses];
  const schedule = (callback, ms) => {
    timers.set(++timerId, { at: now + ms, callback });
    return timerId;
  };
  const inputs = ids.map((id, index) => ({
    id, value: '', disabled: index > (isKyiv ? 1 : 0),
    getAttribute: name => index === 2 && name === 'data-key-group' && inputQueueAttribute ? (houseQueues?.[inputs[index].value] ?? queue) : null,
    classList: { contains: () => !inputs[index].disabled },
    oninput() {},
    dispatchEvent(event) {
      if (event.type !== 'input') return;
      searches.push([id, this.value]);
      lists.clear();
      const query = this.value.toLocaleLowerCase('uk');
      if (!query || (index < 2 && query.length < 3)) return;
      lists.set(id + 'autocomplete-list', {
        children: (index === 2 && now < houseChoicesReadyAt ? [] : choices[index]).filter(value => value.toLocaleLowerCase('uk').includes(query)).slice(0, limit)
          .map(value => ({
            tagName: 'DIV', textContent: value.toLocaleLowerCase('uk'),
            querySelector: () => ({ value, getAttribute: name => index === 2 && name === 'data-key-group' ? (houseQueues?.[value] ?? queue) : null }),
            dispatchEvent() {
              inputs[index].value = value;
              clicks.push([id, value]);
              lists.clear();
              if (index === 1) houseChoicesReadyAt = now + houseListDelay;
              if (index < 2) {
                if (clearDependentFields) for (const input of inputs.slice(index + 1)) { input.value = ''; input.disabled = true; }
                schedule(() => { inputs[index + 1].disabled = false; }, delay);
              }
            }
          }))
      });
    }
  }));
  if (initialFields) {
    for (const input of inputs) { input.value = initialFields[input.id] || ''; input.disabled = false; }
    if (initialFields.street) houseChoicesReadyAt = now;
  }
  const coordination = new EventTarget();
  coordination.addEventListener('ua-shutdowns-list-query', event => {
    const request = JSON.parse(event.detail);
    const index = ids.indexOf(request.field);
    const state = now < readyAt || index === 2 && now < houseChoicesReadyAt ? 'loading' : listState;
    coordination.dispatchEvent(new CustomEvent('ua-shutdowns-list-status', {
      detail: JSON.stringify({ requestId: request.requestId, state, ...(state === 'ready' ? { values: choices[index] } : {}) })
    }));
  });
  const attributes = new Map();
  const session = new Map(preferredOwner ? [['ua-shutdowns:owner:/ua/shutdowns', preferredOwner]] : []);
  const document = {
    body,
    documentElement: { getAttribute: name => attributes.get(name) ?? null, setAttribute: (name, value) => attributes.set(name, value) },
    dispatchEvent: event => coordination.dispatchEvent(event),
    visibilityState: 'visible',
    querySelectorAll: selector => emergencyNotice && selector === '.m-attention__text' ? [{
      textContent: 'Введені екстрені відключення електроенергії. Графіки відключень при цьому не діють.'
    }] : [],
    getElementById(id) {
      if (id === 'discon-fact') return watch ? scheduleRoot : null;
      if (now < readyAt) return null;
      if (isKyiv && id === 'city') return null;
      return inputs.find(input => input.id === id) || lists.get(id);
    },
    addEventListener(type, callback, options) {
      if (type.startsWith('ua-shutdowns-')) return coordination.addEventListener(type, callback, options);
      const group = options?.signal ? listeners : lifecycle;
      const handlers = group.get(type) || new Set();
      handlers.add(callback); group.set(type, handlers);
      options?.signal?.addEventListener('abort', () => {
        handlers.delete(callback);
        if (!handlers.size && group.get(type) === handlers) group.delete(type);
      }, { once: true });
    },
    removeEventListener(type, callback) {
      if (type.startsWith('ua-shutdowns-')) return coordination.removeEventListener(type, callback);
      const handlers = lifecycle.get(type);
      handlers?.delete(callback);
      if (!handlers?.size) lifecycle.delete(type);
    }
  };
  const context = vm.createContext({
    chrome: { runtime: {
      id: 'fixture',
      getURL: path => 'chrome-extension://fixture/' + path,
      onMessage: { addListener: fn => receivers.add(fn), removeListener: fn => receivers.delete(fn) },
      async sendMessage(message) {
      if (['page-owner-alive', 'resume-auto-refresh', 'cancel-auto-refresh', 'address-refresh-state'].includes(message.type)) { controls.push(message); return { ok: true }; }
      messages.push(message);
      if (message.type === 'dtek-schedule-status') return { ok: true };
      if (message.type === 'address-selection-result') return { ok: true };
      if (message.type === 'address-schedule-ready') return { ok: true };
      if (message.type === 'save-address-queue') {
        const failed = failFirstSave && ++saveCount === 1;
        if (saveDelay) await new Promise(resolve => schedule(resolve, saveDelay));
        return failed ? { ok: false, error: 'Temporary storage failure' } : { ok: true };
      }
      assert.equal(message.type, 'get-page-address');
      const takeOwnership = navigationIntent; navigationIntent = false;
      return { ok: true, takeOwnership, automatic: automaticNavigation, showAddresses, viewScope, viewQueue, address: await context.AddressSettings.forPage(location.href, selectedId ?? message.legacyAddressId) };
    } }, storage: { local: { async get() {
      if (storageDelay) await new Promise(resolve => schedule(resolve, storageDelay));
      if (storageError) throw new Error('Storage unavailable');
      const region = isKyiv && !['Київ', 'м. Київ'].includes(address?.city) ? 'krem' : hostname.match(/dtek-([^.]+)/)[1];
      return { scheduleData: fixtureState(savedAddresses || (address ? [{ id: 'fixture-address', region, ...address }] : [])) };
    } } } },
    crypto: require('node:crypto').webcrypto, CustomEvent,
    sessionStorage: { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, value) },
    document, AbortController, Event, KeyboardEvent: Event, MouseEvent: Event,
    watchFixture: watch, readScheduleDays: () => scheduleDays,
    window: { addEventListener: (type, fn) => windowListeners.set(type, fn),
      removeEventListener: type => windowListeners.delete(type) },
    MutationObserver: watch ? class {
      constructor(callback) { this.callback = callback; this.active = false; observers.push(this); }
      observe(target) { this.active = true; this.target = target; }
      disconnect() { this.active = false; }
    } : undefined,
    location, history, URL, URLSearchParams,
    setTimeout: schedule, clearTimeout: id => timers.delete(id),
    Date: class extends Date { static now() { return now; } },
    console: { warn: (...args) => warnings.push(args) }
  });
  vm.runInContext(i18nFixtureSource() + '\n' + sitesSource + '\n' + scheduleSource + '\n' + settingsSource + '\nglobalThis.AddressSettings = AddressSettings;\n' +
    'if (watchFixture) { DtekSchedule.read = () => readScheduleDays().find(day => day.date === DtekSchedule.dateKey()) || null; DtekSchedule.readAll = readScheduleDays; }\n' + ownershipSource + '\n' + source, context);
  return {
    inputs, clicks, searches, warnings, listeners, location, messages, controls,
    schedule,
    owner: () => JSON.parse(session.get('ua-shutdowns:owner:/ua/shutdowns') || 'null')?.id,
    rememberedOwner: () => JSON.parse(session.get('ua-shutdowns:owner:/ua/shutdowns') || 'null')?.id,
    addCopy(id, address) {
      const copyMessages = [];
      const copyReceivers = new Set();
      let alive = true;
      const copyChrome = { ...context.chrome, runtime: { ...context.chrome.runtime,
        id, getURL: path => 'chrome-extension://' + id + '/' + path,
        onMessage: { addListener: fn => copyReceivers.add(fn) },
        async sendMessage(message) {
          if (!alive) throw new Error('Extension context invalidated.');
          if (['page-owner-alive', 'resume-auto-refresh', 'cancel-auto-refresh'].includes(message.type)) return { ok: true };
          copyMessages.push(message);
          return message.type === 'get-page-address' ? { ok: true, address } : { ok: true };
        }
      } };
      const globals = { ...context, chrome: copyChrome };
      vm.runInNewContext(i18nFixtureSource() + '\n' + sitesSource + '\n' + scheduleSource + '\n' +
        'if (watchFixture) { DtekSchedule.read = () => readScheduleDays()[0] || null; DtekSchedule.readAll = readScheduleDays; }\n' +
        ownershipSource + '\n' + source, globals);
      return {
        messages: copyMessages,
        disable() { alive = false; },
        refresh() {
          return new Promise(resolve => {
            for (const receiver of copyReceivers) {
              if (receiver({ type: 'refresh-address-schedule' }, { url: copyChrome.runtime.getURL('popup.html') }, resolve) === true) return;
            }
            resolve(null);
          });
        }
      };
    },
    invalidate(mode = 'missing-runtime') {
      const runtime = context.chrome.runtime;
      if (mode === 'missing-runtime') context.chrome.runtime = undefined;
      else if (mode === 'missing-id') delete runtime.id;
      else {
        runtime.sendMessage = async () => { throw new Error('Extension context invalidated.'); };
        runtime.onMessage.removeListener = () => { throw new Error('Extension context invalidated.'); };
      }
    },
    replaceSchedules(days) { scheduleDays = days; },
    notifySchedule() {
      for (const observer of observers) if (observer.active &&
          (observer.target === body || observer.target === scheduleRoot)) {
        observer.callback([{ target: scheduleRoot, addedNodes: [], removedNodes: [] }]);
      }
    },
    replaceRoot() {
      const previous = scheduleRoot;
      scheduleRoot = { id: 'discon-fact' };
      for (const observer of observers) if (observer.active && observer.target === body) {
        observer.callback([{ target: body, addedNodes: [scheduleRoot], removedNodes: previous ? [previous] : [] }]);
      }
    },
    send(message, sender = { url: 'chrome-extension://fixture/popup.html' }) {
      return new Promise(resolve => {
        for (const receiver of receivers) {
          if (receiver(message, sender, resolve) === true) return;
        }
        resolve(null);
      });
    },
    refresh(sender = { url: 'chrome-extension://fixture/popup.html' }) {
      return new Promise(resolve => {
        for (const receiver of receivers) {
          if (receiver({ type: 'refresh-address-schedule' }, sender, resolve) === true) return;
        }
        resolve(null);
      });
    },
    get watching() { return observers.some(observer => observer.active); },
    advance(ms) { now += ms; },
    visible(value) { document.visibilityState = value ? 'visible' : 'hidden'; lifecycle.get('visibilitychange')?.forEach(fn => fn()); },
    pageHide() { windowListeners.get('pagehide')?.({ persisted: false }); },
    interact(index, value, isTrusted = true, type = 'input') {
      inputs[index].value = value;
      const event = { isTrusted, target: { id: inputs[index].id, closest: () => inputs[index] } };
      listeners.get(type)?.forEach(fn => fn(event));
      lifecycle.get(type)?.forEach(fn => fn(event));
    },
    async finish() {
      for (let step = 0; step < 2000; step++) {
        // Drain the promise chain between browser timer tasks.
        for (let index = 0; index < 30; index++) await Promise.resolve();
        if (!timers.size) return;
        const [id, timer] = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        timers.delete(id);
        now = timer.at;
        timer.callback();
      }
      throw new Error('Automation did not terminate');
    }
  };
}

test('selects canonical labels and the correct building despite formatting changes', async () => {
  const p = page({ cities: ['Обухівська ТГ', 'м. Обухів'],
    streets: ['вул. Мирного Панаса', 'вул. Миру'],
    houses: ['1А', '117А', '17/1', '17', '17A'] });
  await p.finish();
  assert.deepEqual(p.clicks, [['city', 'м. Обухів'], ['street', 'вул. Миру'], ['house_num', '17A']]);
  assert.equal(p.listeners.size, 0);
  assert.equal(p.warnings.length, 0);
});

test('does not search or change fields when no address has been saved', async () => {
  const p = page({ address: null });
  await p.finish();
  assert.deepEqual(p.searches, []);
  assert.deepEqual(p.clicks, []);
  assert.deepEqual(p.inputs.map(input => input.value), ['', '', '']);
  assert.equal(p.warnings.length, 0);
  assert.equal(p.listeners.size, 0);
});

test('reports an emergency notice without attempting address selection or saving a schedule', async () => {
  const p = page({ emergencyNotice: true, hostname: 'www.dtek-dnem.com.ua', automaticNavigation: true });
  await p.finish();
  assert.deepEqual(p.messages.map(message => message.type), ['dtek-schedule-status', 'get-page-address']);
  assert.equal(p.messages[0].status, 'emergency');
  assert.deepEqual(p.searches, []);
  assert.equal((await p.refresh()).emergency, true);
});

for (const hostname of ['www.dtek-krem.com.ua', 'www.dtek-dnem.com.ua', 'www.dtek-oem.com.ua', 'www.dtek-dem.com.ua']) {
  test(`selects city, street and house on ${hostname}`, async () => {
    const p = page({ hostname });
    await p.finish();
    assert.deepEqual(p.clicks.map(([id]) => id), ['city', 'street', 'house_num']);
  });
}

for (const hostname of ['www.dtek-kem.com.ua', 'dtek-kem.com.ua']) {
  test(`selects street and house without a city input on ${hostname}`, async () => {
    const p = page({ hostname, address: { city: 'м. Київ', street: 'Миру', house: '17 А' } });
    await p.finish();
    assert.deepEqual(p.clicks, [['street', 'вул. Миру'], ['house_num', '17А']]);
    assert.equal(p.warnings.length, 0);
  });
}

test('does not substitute another settlement with similarly named streets in Kyiv', async () => {
  const p = page({ hostname: 'www.dtek-kem.com.ua' });
  await p.finish();
  assert.deepEqual(p.searches, []);
  assert.deepEqual(p.clicks, []);
  assert.equal(p.listeners.size, 0);
});

test('uses whole words and commits original labels only by clicking', async () => {
  const p = page({ cities: ['Обухівська ТГ', 'М. Обухів'],
    streets: ['Вул. Мирного Панаса', 'Вул. Миру'],
    houses: ['17', '17 Б', '17 А', '117 А'] });
  await p.finish();
  assert.deepEqual(p.searches, [['city', 'Обухів'], ['street', 'Миру'], ['house_num', '17']]);
  assert.deepEqual(p.clicks, [['city', 'М. Обухів'], ['street', 'Вул. Миру'], ['house_num', '17 А']]);
  assert.deepEqual(p.inputs.map(input => input.value), ['М. Обухів', 'Вул. Миру', '17 А']);
});

test('a complete list without the requested street does not substitute a similar spelling', async () => {
  const p = page({ streets: ['вул. Героїв Майдану', 'вул. Героїв Українки'],
    address: { city: 'Обухів', street: 'Героїв України', house: '17 А' } });
  await p.finish();
  assert.deepEqual(p.clicks, [['city', 'м. Обухів']]);
  assert.ok(p.messages.some(message => message.missingField === 'street'));
});

test('adds words for cities, streets and houses when the desired option is not yet shown', async () => {
  const p = page({ cities: ['с. Велика Димерка', 'с. Велика Олександрівка'],
    streets: ['вул. Героїв Майдану', 'вул. Героїв Небесної Сотні'],
    houses: ['17', '17 А'], limit: 1,
    address: { city: 'Велика Олександрівка', street: 'Героїв Небесної Сотні', house: '17 А' } });
  await p.finish();
  assert.deepEqual(p.searches, [
    ['city', 'Велика'], ['city', 'Велика Олександрівка'],
    ['street', 'Героїв'], ['street', 'Героїв Небесної'],
    ['house_num', '17'], ['house_num', '17 А']
  ]);
  assert.deepEqual(p.inputs.map(input => input.value),
    ['с. Велика Олександрівка', 'вул. Героїв Небесної Сотні', '17 А']);
});

test('adds the third word if two words still do not reveal the desired option', async () => {
  const p = page({ streets: ['вул. Героїв Небесної Варти', 'вул. Героїв Небесної Сотні'], limit: 1,
    address: { city: 'Обухів', street: 'Героїв Небесної Сотні', house: '17 А' } });
  await p.finish();
  assert.deepEqual(p.searches.filter(([id]) => id === 'street'),
    [['street', 'Героїв'], ['street', 'Героїв Небесної'], ['street', 'Героїв Небесної Сотні']]);
  assert.equal(p.inputs[1].value, 'вул. Героїв Небесної Сотні');
});

test('skips geographical types when forming queries and preserves whole hyphenated names', async () => {
  const p = page({ cities: ['м. Кам’янець-Подільський'], streets: ['вул. Лесі Українки'],
    address: { city: 'М. Кам’янець-Подільський', street: 'вул. Лесі Українки', house: '17 А' } });
  await p.finish();
  assert.deepEqual(p.searches, [['city', 'Кам’янець-Подільський'], ['street', 'Лесі'], ['house_num', '17']]);
  assert.equal(p.clicks.length, 3);
});

test('waits for the form and for dependent fields to become ready', async () => {
  const p = page({ readyAt: 300, delay: 700 });
  await p.finish();
  assert.equal(p.clicks.length, 3);
});

test('a missing city stops the sequence and restores the original field value', async () => {
  const p = page({ cities: ['м. Київ'] });
  await p.finish();
  assert.deepEqual(p.clicks, []);
  assert.equal(p.inputs[0].value, '');
  assert.equal(p.listeners.size, 0);
});

test('does not substitute a different building number', async () => {
  const p = page({ houses: ['1А', '117А', '18А'] });
  await p.finish();
  assert.equal(p.clicks.length, 2);
  assert.equal(p.inputs[2].value, '');
});

test('trusted manual interaction cancels pending selection without overwriting it', async () => {
  const p = page({ delay: 700 });
  p.schedule(() => p.interact(0, 'м. Київ', true, 'pointerdown'), 100);
  await p.finish();
  assert.deepEqual(p.clicks, [['city', 'м. Обухів']]);
  assert.equal(p.inputs[0].value, 'м. Київ');
  assert.equal(p.listeners.size, 0);
});

test('synthetic events do not cancel automation', async () => {
  const p = page({ readyAt: 300 });
  p.interact(0, '', false);
  await p.finish();
  assert.equal(p.clicks.length, 3);
});

test('manual interaction while settings load prevents subsequent automatic selection', async () => {
  const p = page({ storageDelay: 700 });
  p.interact(0, 'м. Київ');
  await p.finish();
  assert.deepEqual(p.clicks, []);
  assert.equal(p.inputs[0].value, 'м. Київ');
  assert.equal(p.listeners.size, 0);
});

test('storage failures stop selection without substituting the default address', async () => {
  const p = page({ storageError: true });
  await p.finish();
  assert.deepEqual(p.clicks, []);
  assert.equal(p.warnings.length, 1);
  assert.equal(p.listeners.size, 0);
});

test('manual changes after completion persist', async () => {
  const p = page();
  await p.finish();
  p.interact(0, 'м. Київ');
  await p.finish();
  assert.equal(p.inputs[0].value, 'м. Київ');
  assert.equal(p.clicks.length, 3);
});

test('a field that never becomes ready times out and releases listeners', async () => {
  const p = page({ readyAt: Infinity });
  await p.finish();
  assert.deepEqual(p.clicks, []);
  assert.equal(p.listeners.size, 0);
});


test('a tab-specific address ID selects the intended house among multiple saved addresses', async () => {
  const p = page({ houses: ['17 А', '23'], selectedId: 'second', savedAddresses: [
    { id: 'first', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' },
    { id: 'second', region: 'krem', city: 'Обухів', street: 'Миру', house: '23' }
  ] });
  await p.finish();
  assert.equal(p.inputs[2].value, '23');
});

test('a deleted tab-specific ID does not fall back to a different house', async () => {
  const p = page({ selectedId: 'deleted' });
  await p.finish();
  assert.deepEqual(p.clicks, []);
});

test('reads an old address fragment without changing the URL', async () => {
  const p = page({ fragment: '#ua-shutdowns-address=second&section=schedule', houses: ['17 А', '23'],
    savedAddresses: [
      { id: 'first', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' },
      { id: 'second', region: 'krem', city: 'Обухів', street: 'Миру', house: '23' }
    ] });
  await p.finish();
  assert.equal(p.inputs[2].value, '23');
  assert.equal(p.messages[0].legacyAddressId, 'second');
  assert.equal(p.location.href, 'https://www.dtek-krem.com.ua/ua/shutdowns#ua-shutdowns-address=second&section=schedule');
});

test('preserves an old fragment without overriding a newer internal choice', async () => {
  const p = page({ fragment: '#ua-shutdowns-address=deleted', selectedId: 'fixture-address' });
  await p.finish();
  assert.equal(p.location.href, 'https://www.dtek-krem.com.ua/ua/shutdowns#ua-shutdowns-address=deleted');
  assert.equal(p.inputs[2].value, '17А');
});

test('preserves ordinary site anchors', async () => {
  const p = page({ fragment: '#schedule' });
  await p.finish();
  assert.equal(p.location.href, 'https://www.dtek-krem.com.ua/ua/shutdowns#schedule');
  assert.equal(p.inputs[2].value, '17А');
});

test('saves the queue from the selected building option for the exact address', async () => {
  const p = page({ queue: 'GPV4.2' });
  await p.finish();
  const saved = p.messages.find(message => message.type === 'save-address-queue');
  assert.equal(saved.queue, '4.2');
  assert.equal(saved.address.id, 'fixture-address');
  assert.equal(saved.address.house, '17 А');
});

test('reads the current site queue even when the saved address already has another queue', async () => {
  const savedAddresses = [{ id: 'fixture-address', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А', queue: '1.1' }];
  for (const [queue, expected] of [['GPV4.2', '4.2'], ['GPV2.1', '2.1'], [null, '']]) {
    const p = page({ savedAddresses, queue });
    await p.finish();
    assert.equal(p.messages.find(message => message.type === 'save-address-queue').queue, expected);
  }
});

test('preserves multiple queues and clears unavailable queue data', async () => {
  for (const [queue, expected] of [['GPV1.1,GPV3.2,GPV1.1', '1.1, 3.2'], [null, ''], ['unexpected', '']]) {
    const p = page({ queue });
    await p.finish();
    assert.equal(p.messages.find(message => message.type === 'save-address-queue').queue, expected);
  }
});

test('does not save a queue if building selection fails or manual interaction cancels selection', async () => {
  const missing = page({ houses: ['99'] });
  await missing.finish();
  assert.equal(missing.messages.some(message => message.type === 'save-address-queue'), false);
  const cancelled = page({ readyAt: 300 });
  cancelled.interact(0, 'Київ');
  await cancelled.finish();
  assert.equal(cancelled.messages.some(message => message.type === 'save-address-queue'), false);
});

test('collects both days and saves later table changes without selecting the address again', async () => {
  const today = { date: '2026-11-15', lines: [[[150, 780]]] };
  const tomorrow = { date: '2026-11-16', lines: [[]] };
  const p = page({ watch: true, scheduleDays: [today, tomorrow] });
  await p.finish();
  const first = p.messages.find(message => message.type === 'save-address-queue');
  assert.deepEqual(first.schedules, [today, tomorrow]);
  const updated = { ...today, lines: [[[180, 810]]] };
  p.replaceSchedules([updated, tomorrow]);
  p.notifySchedule();
  await p.finish();
  const last = p.messages.filter(message => message.type === 'save-address-queue').at(-1);
  assert.deepEqual(last.schedules, [updated, tomorrow]);
  assert.equal(p.clicks.length, 3);
  assert.equal(p.watching, true);
  assert.equal(p.warnings.length, 0);
});

test('schedule observation pauses in background tabs and stops after a manual address change', async () => {
  const today = { date: '2026-11-15', lines: [[]] };
  const p = page({ watch: true, scheduleDays: [today] });
  await p.finish();
  const saves = () => p.messages.filter(message => message.type === 'save-address-queue').length;
  const before = saves();
  p.visible(false);
  p.replaceSchedules([{ ...today, lines: [[[0, 1440]]] }]);
  p.notifySchedule();
  await p.finish();
  assert.equal(p.watching, false);
  assert.equal(saves(), before);
  p.visible(true);
  await p.finish();
  assert.equal(p.watching, true);
  assert.equal(saves(), before + 1);
  p.interact(1, 'Інша вулиця');
  assert.equal(p.watching, false);
  p.notifySchedule();
  await p.finish();
  assert.equal(saves(), before + 1);
});

test('unloading the page disconnects schedule observation', async () => {
  const p = page({ watch: true, scheduleDays: [{ date: '2026-11-15', lines: [[]] }] });
  await p.finish();
  p.pageHide();
  assert.equal(p.watching, false);
});

test('popup refresh reads changed table data even when no mutation was observed', async () => {
  const today = { date: '2026-11-15', lines: [[[60, 120]]] };
  const updated = { ...today, lines: [[[180, 810]]] };
  const p = page({ watch: true, scheduleDays: [today] });
  await p.finish();
  p.replaceSchedules([updated]);
  const refresh = p.refresh();
  await p.finish();
  assert.equal((await refresh).ok, true);
  assert.deepEqual(p.messages.at(-1).schedules, [updated]);
  assert.equal(p.clicks.length, 3);
  assert.equal(await p.refresh({ url: 'https://www.dtek-krem.com.ua/ua/shutdowns' }), null);
  p.interact(2, '99');
  assert.equal(await p.refresh(), null);
});

test('popup refresh waits for its save when an earlier save is still pending', async () => {
  const today = { date: '2026-11-15', lines: [[]] };
  const p = page({ watch: true, scheduleDays: [today], saveDelay: 700 });
  await p.finish();
  p.replaceSchedules([{ ...today, lines: [[[0, 60]]] }]);
  p.notifySchedule();
  let completed = false;
  let refresh;
  const updated = { ...today, lines: [[[240, 420]]] };
  p.schedule(() => {
    p.replaceSchedules([updated]);
    refresh = p.refresh().then(result => { completed = true; return result; });
  }, 300);
  p.schedule(() => assert.equal(completed, false), 1000);
  await p.finish();
  assert.equal((await refresh).ok, true);
  assert.deepEqual(p.messages.at(-1).schedules, [updated]);
});

test('continues observing when the site replaces or inserts the schedule container', async () => {
  for (const rootReady of [true, false]) {
    const p = page({ watch: true, rootReady });
    await p.finish();
    const updated = { date: '2026-11-15', lines: [[[180, 810]]] };
    p.replaceSchedules([updated]);
    p.replaceRoot();
    await p.finish();
    assert.deepEqual(p.messages.at(-1).schedules, [updated]);
    assert.equal(p.watching, true);
  }
});

test('an initial save failure does not prevent later schedule synchronization', async () => {
  const today = { date: '2026-11-15', lines: [[]] };
  const p = page({ watch: true, scheduleDays: [today], failFirstSave: true });
  await p.finish();
  assert.equal(p.watching, true);
  assert.equal(p.warnings.length, 1);
  const updated = { ...today, lines: [[[120, 240]]] };
  p.replaceSchedules([updated]);
  p.notifySchedule();
  await p.finish();
  assert.deepEqual(p.messages.at(-1).schedules, [updated]);
});

test('invalidated extension contexts stop schedule observation without warnings or repeated saves', async () => {
  for (const mode of ['missing-runtime', 'missing-id', 'throw-on-send']) {
    const p = page({ watch: true, scheduleDays: [{ date: '2026-11-15', lines: [[]] }] });
    await p.finish();
    const before = p.messages.length;
    p.notifySchedule(); // Invalidation can happen while a debounced save is pending.
    p.invalidate(mode);
    await p.finish();
    assert.equal(p.watching, false, mode);
    assert.equal(p.warnings.length, 0, mode);
    p.notifySchedule();
    p.visible(false);
    p.visible(true);
    p.pageHide();
    await p.finish();
    assert.equal(p.watching, false, mode);
    assert.equal(p.messages.length, before, mode);
  }
});

test('visibility and popup refresh safely stop a watcher when the runtime disappears', async () => {
  for (const trigger of ['visibility', 'popup']) {
    const p = page({ watch: true, scheduleDays: [{ date: '2026-11-15', lines: [[]] }] });
    await p.finish();
    p.invalidate();
    if (trigger === 'visibility') p.visible(true);
    else assert.equal(await p.refresh(), null);
    await p.finish();
    assert.equal(p.watching, false);
    assert.equal(p.warnings.length, 0);
    assert.equal(await p.refresh(), null);
  }
});

const otherAddress = { id: 'other-address', region: 'krem', city: 'Обухів', street: 'Садова', house: '23' };

test('two isolated copies sharing the form select only one complete address', async () => {
  const p = page({ streets: ['вул. Миру', 'вул. Садова'], houses: ['17 А', '23'] });
  const other = p.addCopy('store', otherAddress);
  await p.finish();
  assert.equal(p.clicks.length, 3);
  const owner = p.owner();
  assert.ok(['fixture', 'store'].includes(owner));
  assert.deepEqual(p.inputs.map(input => input.value), owner === 'fixture'
    ? ['м. Обухів', 'вул. Миру', '17 А'] : ['м. Обухів', 'вул. Садова', '23']);
  const inactiveMessages = owner === 'fixture' ? other.messages : p.messages;
  assert.equal(inactiveMessages.some(m => m.type === 'save-address-queue'), false);
});

test('refresh from an inactive copy immediately takes ownership and stops old schedule saves', async () => {
  const p = page({ preferredOwner: 'fixture', watch: true,
    scheduleDays: [{ date: '2026-11-15', lines: [[]] }],
    streets: ['вул. Миру', 'вул. Садова'], houses: ['17 А', '23'] });
  const other = p.addCopy('store', otherAddress);
  await p.finish();
  assert.equal(p.owner(), 'fixture');
  const firstCount = p.messages.filter(m => m.type === 'save-address-queue').length;
  const takeover = other.refresh();
  assert.equal(p.owner(), 'store'); // Must change before asynchronous address loading.
  assert.equal(p.rememberedOwner(), 'store');
  await p.finish();
  assert.equal((await takeover)?.ok, true, JSON.stringify({ warnings: p.warnings.map(w => w.map(v => v?.message || v)), clicks: p.clicks, messages: other.messages }));
  assert.deepEqual(p.inputs.map(input => input.value), ['м. Обухів', 'вул. Садова', '23']);
  p.notifySchedule(); await p.finish();
  assert.equal(p.messages.filter(m => m.type === 'save-address-queue').length, firstCount);
  assert.ok(other.messages.some(m => m.type === 'save-address-queue'));
  const back = p.refresh();
  assert.equal(p.owner(), 'fixture');
  await p.finish();
  assert.equal((await back).ok, true);
  assert.deepEqual(p.inputs.map(input => input.value), ['м. Обухів', 'вул. Миру', '17 А']);
});

test('takeover during dependent-field loading cancels the previous address selection', async () => {
  const p = page({ preferredOwner: 'fixture', delay: 700,
    streets: ['вул. Миру', 'вул. Садова'], houses: ['17 А', '23'] });
  const other = p.addCopy('store', otherAddress);
  let takeover;
  p.schedule(() => { takeover = other.refresh(); assert.equal(p.owner(), 'store'); }, 100);
  await p.finish();
  assert.equal((await takeover)?.ok, true, JSON.stringify({ warnings: p.warnings.map(w => w.map(v => v?.message || v)), clicks: p.clicks, messages: other.messages }));
  assert.equal(p.clicks.some(([id, value]) => id === 'street' && value === 'вул. Миру'), false);
  assert.equal(p.clicks.some(([id, value]) => id === 'house_num' && value === '17 А'), false);
  assert.equal(p.messages.some(m => m.type === 'save-address-queue'), false);
  assert.deepEqual(p.inputs.map(input => input.value), ['м. Обухів', 'вул. Садова', '23']);
});

test('a worker navigation intent overrides the remembered owner without URL or DOM markers', async () => {
  const p = page({ preferredOwner: 'store', navigationIntent: true,
    streets: ['вул. Миру', 'вул. Садова'], houses: ['17 А', '23'] });
  const other = p.addCopy('store', otherAddress);
  await p.finish();
  assert.equal(p.owner(), 'fixture');
  assert.deepEqual(p.inputs.map(input => input.value), ['м. Обухів', 'вул. Миру', '17 А']);
  assert.equal(other.messages.some(m => m.type === 'save-address-queue'), false);
  assert.equal(p.location.href, 'https://www.dtek-krem.com.ua/ua/shutdowns');
});

test('reading the site form returns its values without selecting or claiming an address', async () => {
  const p = page({ address: null }); await p.finish();
  p.interact(0, 'м. Обухів');
  p.inputs[1].disabled = false; p.interact(1, 'вул. Миру');
  p.inputs[2].disabled = false; p.interact(2, '17А');
  const result = await p.send({ type: 'read-address-page' });
  assert.deepEqual(JSON.parse(JSON.stringify(result.fields)), { region: 'krem', city: 'м. Обухів', street: 'вул. Миру', house: '17А' });
  assert.equal(p.clicks.length, 0);
  assert.equal(p.owner(), undefined);
});

test('draft previews fill the available prefix and never save a queue for an unsaved address', async () => {
  const p = page({ address: null }); await p.finish();
  const value = { region: 'krem', city: 'Обухів', street: '', house: '' };
  const city = p.send({ type: 'preview-address-draft', fields: value }); await p.finish();
  assert.equal((await city).ok, true);
  assert.deepEqual(p.clicks, [['city', 'м. Обухів']]);
  const complete = p.send({ type: 'preview-address-draft', fields: { ...value, street: 'Миру', house: '17 А' } });
  await p.finish();
  assert.equal((await complete).complete, true);
  assert.equal(p.inputs[2].value, '17А');
  assert.equal(p.messages.some(m => m.type === 'save-address-queue'), false);
});

test('draft previews reject a different region and do not substitute a similar house', async () => {
  const p = page({ address: null, houses: ['17 Б'] }); await p.finish();
  const fields = { region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  assert.equal((await p.send({ type: 'preview-address-draft', fields: { ...fields, region: 'oem' } })).ok, false);
  assert.equal(p.clicks.length, 0);
  const preview = p.send({ type: 'preview-address-draft', fields }); await p.finish();
  assert.equal((await preview).notFound, true);
  assert.equal(p.clicks.some(([id]) => id === 'house_num'), false);
  assert.equal(p.messages.some(m => m.type === 'save-address-queue'), false);
});

async function capture(p, address) {
  const snapshot = await p.send({ type: 'read-address-page' });
  const result = p.send({ type: 'capture-address-schedule', pageToken: snapshot.pageToken, address });
  await p.finish();
  return result;
}

test('capturing a manually selected address parses the page and watches updates without changing any fields', async () => {
  const today = { date: '2026-11-15', lines: [[[60, 120]]] };
  const p = page({ address: null, watch: true, scheduleDays: [today] }); await p.finish();
  const address = { id: 'new', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  for (const [index, value] of ['м. Обухів', 'вул. Миру', '17А'].entries()) {
    p.inputs[index].disabled = false; p.interact(index, value);
  }
  const result = await capture(p, address);
  assert.equal(result.ok, true);
  assert.equal(result.queue, '1.1');
  assert.deepEqual(result.schedules, [today]);
  assert.equal(p.clicks.length, 0);
  assert.equal(p.searches.length, 0);
  assert.equal(p.watching, true);
  const changed = { ...today, lines: [[[180, 240]]] };
  p.replaceSchedules([changed]); p.notifySchedule(); await p.finish();
  assert.deepEqual(p.messages.at(-1).schedules, [changed]);
  assert.equal(p.messages.at(-1).address.id, address.id);
});

test('capturing an already previewed address preserves its queue without replaying autocomplete', async () => {
  const p = page({ address: null, queue: 'GPV4.2' }); await p.finish();
  const address = { id: 'new', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  const preview = p.send({ type: 'preview-address-draft', fields: address }); await p.finish();
  assert.equal((await preview).ok, true);
  p.inputs[2].getAttribute = () => null;
  const clicks = p.clicks.length;
  const result = await capture(p, address);
  assert.equal(result.ok, true);
  assert.equal(result.queue, '4.2');
  assert.equal(p.clicks.length, clicks);
});

test('capture refuses another house or a changed document without modifying the page', async () => {
  const p = page(); await p.finish();
  const clicks = p.clicks.length;
  const address = { id: 'new', region: 'krem', city: 'Обухів', street: 'Миру', house: '99' };
  assert.equal((await capture(p, address)).ok, false);
  assert.equal((await p.send({ type: 'capture-address-schedule', address, pageToken: 'previous-page' })).ok, false);
  assert.equal(p.clicks.length, clicks);
});

test('capture does not wait for or restart an automatic selection still loading from the worker', async () => {
  const p = page({ storageDelay: 700, navigationIntent: true });
  for (const [index, value] of ['м. Обухів', 'вул. Миру', '17А'].entries()) {
    p.inputs[index].disabled = false; p.inputs[index].value = value;
  }
  const address = { id: 'new', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  const snapshot = await p.send({ type: 'read-address-page' });
  const result = await p.send({ type: 'capture-address-schedule', address, pageToken: snapshot.pageToken });
  assert.equal(result.ok, true);
  await p.finish();
  assert.equal(p.clicks.length, 0);
  assert.equal(p.searches.length, 0);
});

test('returning to the address list is requested only after the new address schedule is saved', async () => {
  const p = page({ showAddresses: true }); await p.finish();
  const save = p.messages.findIndex(message => message.type === 'save-address-queue');
  const ready = p.messages.findIndex(message => message.type === 'address-schedule-ready');
  assert.ok(save >= 0);
  assert.ok(ready > save);
  assert.equal(p.messages[ready].addressId, 'fixture-address');
});

const automaticSender = { url: 'chrome-extension://fixture/background.js' };
test('completed lists identify the missing address field without treating it as a request error', async () => {
  for (const [field, choices] of [['city', { cities: [] }], ['street', { streets: [] }], ['house', { houses: [] }]]) {
    const p = page({ ...choices, automaticNavigation: true });
    await p.finish();
    const state = await p.send({ type: 'auto-refresh-state' }, automaticSender);
    assert.equal(state.lastResult.missingField, field);
    assert.equal(state.lastResult.notFound, true);
    assert.ok(p.messages.some(message => message.type === 'address-selection-result' && message.missingField === field));
    assert.equal(p.messages.some(message => message.type === 'save-address-queue'), false);
  }
});

test('loading and failed requests never report a missing building', async () => {
  for (const listState of ['loading', 'error']) {
    const p = page({ houses: [], listState, automaticNavigation: true });
    await p.finish();
    const state = await p.send({ type: 'auto-refresh-state' }, automaticSender);
    assert.equal(state.lastResult.ok, false);
    assert.equal(state.lastResult.missingField, undefined);
    assert.equal(p.messages.some(message => message.type === 'address-selection-result' && message.missingField), false);
  }
});
async function scheduled(p, address, extra = {}) {
  const state = await p.send({ type: 'auto-refresh-state' }, automaticSender);
  const result = p.send({ type: 'auto-refresh-address', address, pageToken: state.pageToken, ...extra }, automaticSender);
  await p.finish();
  return result;
}

test('saved building spelling does not prevent automatic selection of equivalent site labels', async () => {
  const day = { date: '2026-11-15', lines: [[[60, 120]]] };
  for (const [saved, canonical] of [['17А', '17 А'], ['17A', '17А'], ['17А', '17A'], ['17/1', '17 / 1']]) {
    const p = page({ houses: ['17', canonical, '17Б', '117А'], watch: true, scheduleDays: [day] });
    await p.finish();
    const result = await scheduled(p, { id: 'saved', region: 'krem', city: 'Обухів', street: 'Миру', house: saved });
    assert.equal(result.ok, true, saved + ' → ' + canonical);
    assert.equal(p.inputs[2].value, canonical);
  }
});

test('initial page selection never substitutes another building letter or suffix', async () => {
  for (const house of ['17Б', '17', '17/1']) {
    const p = page({ houses: [house], address: { city: 'Обухів', street: 'Миру', house: '17А' } });
    await p.finish();
    assert.equal(p.clicks.some(([id]) => id === 'house_num'), false);
    assert.equal(p.messages.some(message => message.type === 'save-address-queue'), false);
  }
});

test('scheduled address selection can read and save schedules in a hidden existing page without focusing it', async () => {
  const day = { date: '2026-11-15', lines: [[[60, 120]]] };
  const p = page({ houses: ['17А', '18'], watch: true, scheduleDays: [day] }); await p.finish();
  p.visible(false);
  const address = { id: 'second', region: 'krem', city: 'Обухів', street: 'Миру', house: '18' };
  const result = await scheduled(p, address);
  assert.equal(result.ok, true);
  assert.equal(p.inputs[2].value, '18');
  assert.equal(p.messages.at(-1).address.id, 'second');
  assert.deepEqual(p.messages.at(-1).schedules, [day]);
  assert.equal(p.watching, true);
  await p.send({ type: 'end-auto-refresh' }, automaticSender);
  assert.equal(p.watching, false);
  p.visible(true); await p.finish();
  assert.equal(p.controls.at(-1).type, 'resume-auto-refresh');
});

test('scheduled selection requires exact address matches and an available schedule', async () => {
  const p = page({ watch: true, scheduleDays: [] }); await p.finish();
  const count = p.messages.filter(message => message.type === 'save-address-queue').length;
  const address = { id: 'second', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  assert.equal((await scheduled(p, { ...address, house: '17 Б' })).ok, false);
  assert.equal((await scheduled(p, address)).ok, false);
  assert.equal(p.messages.filter(message => message.type === 'save-address-queue').length, count);
});

test('scheduled selection respects ownership, document identity and recent manual changes', async () => {
  const p = page(); await p.finish();
  const address = { id: 'second', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  assert.equal((await p.send({ type: 'auto-refresh-address', address, pageToken: 'old-document' }, automaticSender)).ok, false);
  const state = await p.send({ type: 'auto-refresh-state' }, automaticSender);
  assert.equal((await p.send({ type: 'auto-refresh-address', address, pageToken: state.pageToken })).ok, false, 'Popup cannot invoke scheduled processing');
  assert.equal((await scheduled(p, { ...address, region: 'oem' })).ok, false);
  const copy = p.addCopy('other', { ...address, house: '17 А' });
  await p.finish(); const takeover = copy.refresh(); await p.finish(); await takeover;
  const clicks = p.clicks.length;
  assert.equal((await scheduled(p, address)).ok, false);
  assert.equal(p.clicks.length, clicks);
});

test('manual interaction cancels pending scheduled work and prevents further scheduled selection', async () => {
  const p = page({ watch: true, scheduleDays: [{ date: '2026-11-15', lines: [[]] }] }); await p.finish();
  const address = { id: 'second', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  assert.equal((await scheduled(p, address)).ok, true);
  p.interact(1, 'Інша вулиця'); await p.finish();
  assert.equal(p.controls.at(-1).type, 'cancel-auto-refresh');
  assert.equal(p.watching, false);
  assert.equal((await scheduled(p, address)).ok, false);
});

test('automatic navigation applies strict matching to initial document selection too', async () => {
  const p = page({ automaticNavigation: true, streets: ['вул. Героїв Українки'],
    address: { city: 'Обухів', street: 'Героїв України', house: '17 А' } });
  await p.finish();
  assert.equal(p.clicks.some(([id]) => id === 'street'), false);
  assert.equal(p.messages.some(message => message.type === 'save-address-queue'), false);
  const state = await p.send({ type: 'auto-refresh-state' }, automaticSender);
  assert.equal(state.lastResult.ok, false);
  assert.equal(state.lastResult.addressId, 'fixture-address');
});

for (const [hostname, address] of [
  ['www.dtek-kem.com.ua', { city: 'Київ', street: 'Хрещатик', house: '22' }],
  ['www.dtek-krem.com.ua', { city: 'Обухів', street: 'Каштанова', house: '20' }]
]) {
  test(`waits for delayed building suggestions at ${address.city}, ${address.street}, ${address.house}`, async () => {
    const p = page({ hostname, address, automaticNavigation: true, houseListDelay: 2000,
      streets: ['вул. ' + address.street], houses: [address.house], watch: true,
      scheduleDays: [{ date: '2026-11-15', lines: [[]] }] });
    await p.finish();
    assert.equal(p.inputs[2].value, address.house);
    assert.equal(p.searches.filter(([id]) => id === 'house_num').length, 1, 'Wait for the real list before querying suggestions');
    const state = await p.send({ type: 'auto-refresh-state' }, automaticSender);
    assert.equal(state.lastResult.ok, true);
  });
}

test('manual-input protection expires after 30 seconds without further input', async () => {
  const p = page({ watch: true, scheduleDays: [{ date: '2026-11-15', lines: [[]] }] }); await p.finish();
  p.interact(1, 'Миру');
  assert.equal((await p.send({ type: 'auto-refresh-state' }, automaticSender)).editing, true);
  p.advance(29999);
  assert.equal((await p.send({ type: 'auto-refresh-state' }, automaticSender)).editing, true);
  p.advance(1);
  assert.equal((await p.send({ type: 'auto-refresh-state' }, automaticSender)).editing, false);
  const address = { id: 'second', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  const result = p.send({ type: 'auto-refresh-address', address,
    pageToken: (await p.send({ type: 'auto-refresh-state' }, automaticSender)).pageToken }, automaticSender);
  await p.finish(); await result;
  assert.ok(p.messages.some(message => message.type === 'save-address-queue' && message.address.id === 'second'));
});

test('switching away from a tab clears its recent manual-input protection immediately', async () => {
  const p = page(); await p.finish();
  p.interact(1, 'Миру');
  assert.equal((await p.send({ type: 'auto-refresh-state' }, automaticSender)).editing, true);
  p.visible(false);
  assert.equal((await p.send({ type: 'auto-refresh-state' }, automaticSender)).editing, false);
  p.visible(true);
  assert.equal((await p.send({ type: 'auto-refresh-state' }, automaticSender)).editing, false);
});

test('finishing a batch continues watching the last loaded address without reselecting it', async () => {
  const day = { date: '2026-11-15', lines: [[[60, 120]]] };
  const p = page({ watch: true, scheduleDays: [day] }); await p.finish();
  const address = { id: 'last', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  await scheduled(p, address);
  assert.equal(p.watching, true);
  const clicks = p.clicks.length;
  const state = await p.send({ type: 'auto-refresh-state' }, automaticSender);
  await p.send({ type: 'end-auto-refresh' }, automaticSender); await p.finish();
  assert.equal(p.clicks.length, clicks);
  assert.equal(p.watching, true);
  p.replaceSchedules([{ ...day, lines: [[[180, 240]]] }]); p.notifySchedule(); await p.finish();
  assert.equal(p.messages.at(-1).address.id, 'last');
  assert.deepEqual(p.messages.at(-1).schedules[0].lines, [[[180, 240]]]);
});


test('viewing an already selected address makes no selections or schedule writes', async () => {
  const initialFields = { city: 'м. Обухів', street: 'вул. Миру', house_num: '17A' };
  const p = page({ address: null, initialFields }); await p.finish();
  const before = p.messages.length;
  const viewing = p.send({ type: 'view-address-page', address: { id: 'saved', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' } },
    { url: 'chrome-extension://fixture/background.js' });
  await p.finish();
  assert.equal((await viewing).ok, true);
  assert.deepEqual(p.clicks, []);
  assert.deepEqual(p.searches, []);
  assert.equal(p.messages.length, before);
});

test('viewing changes only the first differing component and its dependent fields', async () => {
  const wanted = { id: 'saved', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  for (const [initialFields, expected] of [
    [{ city: 'м. Обухів', street: 'вул. Миру', house_num: '16' }, ['house_num']],
    [{ city: 'м. Обухів', street: 'вул. Нова', house_num: '17 А' }, ['street', 'house_num']],
    [{ city: 'м. Ірпінь', street: 'вул. Миру', house_num: '17 А' }, ['city', 'street', 'house_num']]
  ]) {
    const p = page({ address: null, initialFields, clearDependentFields: true }); await p.finish();
    const viewing = p.send({ type: 'view-address-page', address: wanted },
      { url: 'chrome-extension://fixture/background.js' });
    await p.finish();
    assert.equal((await viewing).ok, true);
    assert.deepEqual(p.clicks.map(([field]) => field), expected);
    assert.deepEqual(p.inputs.map(input => input.value), ['м. Обухів', 'вул. Миру', '17А']);
    assert.equal(p.messages.some(message => message.type === 'save-address-queue'), false);
    assert.equal(p.warnings.length, 0);
  }
});

test('viewing validates the regional operator and sender before changing any fields', async () => {
  const p = page({ address: null }); await p.finish();
  const address = { id: 'saved', region: 'oem', city: 'Одеса', street: 'Миру', house: '17' };
  assert.equal((await p.send({ type: 'view-address-page', address }, { url: 'chrome-extension://fixture/background.js' })).ok, false);
  assert.equal((await p.send({ type: 'view-address-page', address: { ...address, region: 'krem' } })).ok, false);
  assert.deepEqual(p.clicks, []);
});


test('viewing a Kyiv building keeps its fixed city and street intact', async () => {
  const p = page({ address: null, hostname: 'www.dtek-kem.com.ua',
    initialFields: { street: 'вул. Хрещатик', house_num: '21' }, streets: ['вул. Хрещатик'], houses: ['22'] });
  await p.finish();
  const viewing = p.send({ type: 'view-address-page', address: { id: 'kyiv', region: 'kem', city: 'Київ', street: 'Хрещатик', house: '22' } },
    { url: 'chrome-extension://fixture/background.js' });
  await p.finish();
  assert.equal((await viewing).ok, true);
  assert.deepEqual(p.clicks, [['house_num', '22']]);
  assert.equal(p.messages.some(message => message.type === 'save-address-queue'), false);
});

test('a view request waits for an in-progress selection before changing only its different building', async () => {
  const p = page({ delay: 100, houses: ['17А', '22'] });
  const viewing = p.send({ type: 'view-address-page', address: { id: 'next', region: 'krem', city: 'Обухів', street: 'Миру', house: '22' } },
    { url: 'chrome-extension://fixture/background.js' });
  await p.finish();
  assert.equal((await viewing).ok, true);
  assert.deepEqual(p.clicks, [['city', 'м. Обухів'], ['street', 'вул. Миру'], ['house_num', '17А'], ['house_num', '22']]);
  assert.equal(p.messages.filter(message => message.type === 'save-address-queue').length, 1);
});

const viewAddress = { id: 'saved', region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
const worker = { url: 'chrome-extension://fixture/background.js' };

test('locality viewing selects only the locality and leaves dependent fields empty', async () => {
  const p = page({ address: null, initialFields: { city: 'м. Ірпінь', street: 'вул. Нова', house_num: '16' }, clearDependentFields: true });
  await p.finish();
  const viewing = p.send({ type: 'view-address-page', address: viewAddress, viewScope: 'city' }, worker);
  await p.finish();
  assert.equal((await viewing).ok, true);
  assert.deepEqual(p.clicks, [['city', 'м. Обухів']]);
  assert.deepEqual(p.inputs.map(input => input.value), ['м. Обухів', '', '']);
  assert.equal(p.messages.some(message => message.type === 'save-address-queue'), false);
});

for (const viewScope of ['region', 'city', 'queue']) {
  test(`matching ${viewScope} viewing leaves a different street and house unchanged`, async () => {
    const p = page({ address: null, initialFields: { city: 'м. Обухів', street: 'вул. Нова', house_num: '16' } });
    await p.finish();
    const viewing = p.send({ type: 'view-address-page', address: viewAddress, viewScope, viewQueue: '1.1' }, worker);
    await p.finish();
    assert.equal((await viewing).ok, true);
    assert.deepEqual(p.clicks, []);
    assert.deepEqual(p.searches, []);
  });
}

for (const [initialFields, expected] of [
  [{ city: 'м. Обухів', street: 'вул. Миру', house_num: '16' }, ['house_num']],
  [{ city: 'м. Обухів', street: 'вул. Нова', house_num: '16' }, ['street', 'house_num']],
  [{ city: 'м. Ірпінь', street: 'вул. Нова', house_num: '16' }, ['city', 'street', 'house_num']]
]) {
  test(`queue viewing changes only the suffix starting at ${expected[0]}`, async () => {
    const p = page({ address: null, initialFields, clearDependentFields: true, houseQueues: { '16': 'GPV2.1', '17А': 'GPV1.1' } });
    await p.finish();
    const viewing = p.send({ type: 'view-address-page', address: viewAddress, viewScope: 'queue', viewQueue: '1.1' }, worker);
    await p.finish();
    assert.equal((await viewing).ok, true);
    assert.deepEqual(p.clicks.map(([field]) => field), expected);
    const state = await p.send({ type: 'read-address-page' }, worker);
    assert.equal(state.queue, '1.1');
    assert.equal(p.messages.some(message => message.type === 'save-address-queue'), false);
  });
}

test('queue viewing reports a changed queue instead of claiming success or guessing another house', async () => {
  const p = page({ address: null, queue: 'GPV2.1', initialFields: { city: 'м. Обухів', street: 'вул. Миру', house_num: '17А' } });
  await p.finish();
  const viewing = p.send({ type: 'view-address-page', address: viewAddress, viewScope: 'queue', viewQueue: '1.1' }, worker);
  await p.finish();
  assert.equal((await viewing).ok, false);
  assert.deepEqual(p.clicks, [['house_num', '17А']]);
});

for (const [viewScope, expected] of [['region', []], ['city', ['city']], ['queue', ['city', 'street', 'house_num']]]) {
  test(`a newly loaded page respects the persisted ${viewScope} viewing scope`, async () => {
    const p = page({ viewScope, viewQueue: '1.1' });
    await p.finish();
    assert.deepEqual(p.clicks.map(([field]) => field), expected);
    assert.equal(p.messages.some(message => message.type === 'save-address-queue'), false);
  });
}

test('queue viewing can read the selected house option when the site does not copy its group to the input', async () => {
  const p = page({ address: null, inputQueueAttribute: false,
    initialFields: { city: 'м. Обухів', street: 'вул. Миру', house_num: '16' } });
  await p.finish();
  const viewing = p.send({ type: 'view-address-page', address: viewAddress, viewScope: 'queue', viewQueue: '1.1' }, worker);
  await p.finish();
  assert.equal((await viewing).ok, true);
  assert.deepEqual(p.clicks, [['house_num', '17А']]);
  assert.equal((await p.send({ type: 'read-address-page' }, worker)).queue, '1.1');
});
