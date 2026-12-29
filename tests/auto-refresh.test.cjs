const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
const read = name => readFileSync(require.resolve('../' + name), 'utf8');
const now = Date.UTC(2026, 10, 29, 12);
const address = (id, region = 'krem', observedAt = null) => ({ id, region, city: 'Обухів', street: 'Миру', house: id,
  schedule: { date: '2026-11-29', lines: [[]], observedAt } });
const tab = (id, region = 'krem', active = false) => ({ id, active, status: 'complete', url: `https://www.dtek-${region}.com.ua/ua/shutdowns` });
const plain = value => JSON.parse(JSON.stringify(value));
function fixture({ minutes = 60, addresses = [address('1'), address('2')], tabs, states = {}, session = {}, draft = false, refresh,
  delayedReload = false, delayedNavigation = false, bootstrap = false, onLoad, createBlocked = false, staysFrozen = false, hideBlankUrl = false, navigationBlocked = false } = {}) {
  const data = structuredClone(session);
  const calls = [];
  const warnings = [];
  const open = tabs || [tab(7)];
  let clock = now;
  const state = new Map(open.map(tab => [tab.id, { owner: true, busy: false, editing: false, visible: !!tab.active,
    fields: addresses.find(item => tab.url.includes('dtek-' + item.region + '.')) || { region: tab.url.match(/dtek-([^.]+)/)?.[1], city: '', street: '', house: '' },
    pageToken: 'page-' + tab.id, ...states[tab.id] }]));
  const preferences = { autoRefreshMinutes: minutes };
  const alarms = new Map();
  function loaded(id) {
    const currentTab = open.find(tab => tab.id === id);
    currentTab.discarded = false;
    if (!staysFrozen) currentTab.frozen = false;
    const current = state.get(id);
    current.pageToken += ':loaded';
    const selection = data['address-for-tab:' + id];
    if (selection?.pending) {
      delete selection.pending;
      delete selection.previousPageToken;
      selection.pageToken = current.pageToken;
    }
    if (bootstrap) {
      const saved = addresses.find(item => item.id === data['address-for-tab:' + id]?.id);
      if (saved) { current.fields = structuredClone(saved); saved.schedule.observedAt = clock; }
    }
    onLoad?.({ current, saved: addresses.find(item => item.id === data['address-for-tab:' + id]?.id), clock, data });
  }
  const chrome = {
    alarms: {
      async get(name) { return alarms.get(name); },
      async create(name, details) { calls.push(['alarm', name, details]); alarms.set(name, { name, scheduledTime: details.when }); },
      async clear(name) { calls.push(['clear', name]); return alarms.delete(name); }
    },
    storage: { session: {
      async get() { return structuredClone(data); },
      async set(values) { Object.assign(data, structuredClone(values)); },
      async remove(key) { delete data[key]; }
    } },
    tabs: {
      async query(details) { calls.push(['query', details]); return structuredClone(open); },
      async get(id) { const item = open.find(tab => tab.id === id); if (!item) throw new Error('Closed tab'); const result = structuredClone(item); if (hideBlankUrl && result.url === 'about:blank') delete result.url; return result; },
      async reload(id) { calls.push(['reload', id]); if (delayedReload) setTimeout(() => loaded(id), 1); else loaded(id); },
      async update(id, details) {
        assert.deepEqual(Object.keys(details), ['url'], 'Never select or activate a tab');
        calls.push(['navigate', id, details.url]);
        if (navigationBlocked) throw new Error('Navigation blocked');
        const currentTab = open.find(tab => tab.id === id);
        const commit = () => {
          currentTab.url = details.url;
          delete currentTab.pendingUrl;
          const region = details.url.match(/dtek-([^.]+)/)[1];
          state.get(id).fields = { region, city: '', street: '', house: '' };
          loaded(id);
        };
        if (delayedNavigation) { currentTab.pendingUrl = details.url; setTimeout(commit, 1); }
        else commit();
        await api.updated(id, { url: details.url });
      },
      async create(details) {
        calls.push(['create', structuredClone(details)]);
        if (createBlocked) throw new Error('Tab creation blocked');
        assert.equal(details.active, false);
        const created = { id: 99, windowId: 1, url: details.url, active: false, status: 'complete' };
        open.push(created);
        state.set(99, { owner: true, busy: false, editing: false, fields: {}, pageToken: 'created' });
        return structuredClone(created);
      },
      async remove(id) { calls.push(['remove', id]); open.splice(open.findIndex(tab => tab.id === id), 1); },
      async sendMessage(id, message) {
        const current = state.get(id);
        if (message.type === 'auto-refresh-state') {
          if (!current) throw new Error('Could not establish connection. Receiving end does not exist.');
          return structuredClone(current);
        }
        calls.push([message.type, id, structuredClone(message)]);
        if (message.type === 'auto-refresh-address') {
          assert.equal(message.pageToken, current.pageToken);
          const result = refresh ? await refresh({ id, message, current, data, api }) : { ok: true };
          if (result?.ok) {
            current.fields = structuredClone(message.address);
            const saved = addresses.find(item => item.id === message.address.id);
            if (saved && !message.restore) saved.schedule.observedAt = clock;
          }
          return result;
        }
        return { ok: true };
      }
    },
    windows: { async update() { assert.fail('Must never focus a window'); } }
  };
  function worker() {
    return vm.runInNewContext(read('dtek-sites.js') + '\n' + read('dtek-schedule.js') + '\n' + read('auto-refresh.js') + '\nAutoRefresh', {
      chrome, URL, setTimeout, clearTimeout, Date: class extends Date { static now() { return clock; } },
      AddressSettings: { async loadPreferences() { return { ...preferences }; }, async list() { return structuredClone(addresses); } },
      AddressNavigation: { key: id => 'address-for-tab:' + id },
      AddressIdentity: { matchesPage: (item, fields) => !!fields && ['region', 'city', 'street', 'house'].every(key => item[key] === fields[key]) },
      AddressSetup: { async forPage() { return draft; } },
      console: { warn: (...args) => warnings.push(args) }
    });
  }
  const api = worker();
  return { api, worker, data, calls, warnings, preferences, alarms, open, state, addresses,
    advance(ms) { clock += ms; },
    refreshed: () => calls.filter(([type, , message]) => type === 'auto-refresh-address' && !message.restore).map(([, id, message]) => [id, message.address.id]) };
}

test('schedules the next individual address deadline and preserves an existing alarm across worker restart', async () => {
  const f = fixture({ addresses: [address('1', 'krem', now - 50 * 60000), address('2', 'krem', now - 20 * 60000)] });
  await f.api.configure();
  assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 10 * 60000);
  await f.worker().configure();
  assert.equal(f.calls.filter(([type]) => type === 'alarm').length, 1);
  f.preferences.autoRefreshMinutes = 30; await f.api.configure();
  assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 60000);
  f.data[f.api.key(7)] = { remaining: ['1'] };
  f.preferences.autoRefreshMinutes = 0; await f.api.configure();
  assert.equal(f.alarms.size, 0);
  assert.equal(f.data[f.api.key(7)], undefined);
});

test('refreshes only overdue addresses, measuring each interval from its latest saved observation', async () => {
  const f = fixture({ addresses: [address('1', 'krem', now - 59 * 60000), address('2', 'krem', now - 60 * 60000), address('3')] });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '2'], [7, '3']]);
  assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 60000);
  f.advance(60000); await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '2'], [7, '3'], [7, '1']]);
  assert.deepEqual(f.warnings, []);
});

test('a manual data update resets only that address deadline', async () => {
  const f = fixture({ addresses: [address('1', 'krem', now - 55 * 60000), address('2', 'krem', now - 50 * 60000)] });
  await f.api.configure();
  f.addresses[0].schedule.observedAt = now;
  await f.api.run();
  assert.deepEqual(f.refreshed(), []);
  f.advance(10 * 60000); await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '2']]);
});

test('retries failures once per minute, caps a cycle at three attempts and resets on the next cycle', async () => {
  const f = fixture({ minutes: 30, addresses: [address('1')], tabs: [tab(7, 'krem', true)],
    refresh: async () => ({ ok: false, notFound: true }) });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1']]);
  assert.equal(f.addresses[0].schedule.observedAt, null, 'Failure must not become a successful observation');
  assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 60000);
  f.advance(59999); await f.worker().run();
  assert.equal(f.refreshed().length, 1);
  f.advance(1); await f.worker().run();
  assert.equal(f.refreshed().length, 2);
  f.advance(60000); await f.worker().run();
  assert.equal(f.refreshed().length, 3);
  assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 32 * 60000);
  for (let minute = 3; minute < 32; minute++) {
    f.advance(60000); await f.worker().run();
    assert.equal(f.refreshed().length, 3);
  }
  f.advance(60000); await f.worker().run();
  assert.equal(f.refreshed().length, 4);
  assert.equal(f.data['automatic-refresh-attempts']['1'].count, 1);
  f.advance(60000); await f.worker().run();
  assert.equal(f.refreshed().length, 5);
});

test('manual success resets failed attempts without delaying other addresses', async () => {
  const f = fixture({ minutes: 30, addresses: [address('1'), address('2', 'krem', now - 29 * 60000)],
    tabs: [tab(7, 'krem', true)], refresh: async () => ({ ok: false }) });
  await f.api.run();
  f.advance(60000);
  f.addresses[0].schedule.observedAt = now + 60000;
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2']]);
  f.advance(60000); await f.api.run();
  f.advance(60000); await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2'], [7, '2'], [7, '2']]);
  f.advance(28 * 60000); await f.api.run();
  assert.deepEqual(f.refreshed().at(-1), [7, '1']);
  assert.equal(f.data['automatic-refresh-attempts']['1'].count, 1);
});

test('a successful retry clears the counter and resumes the normal interval', async () => {
  let fail = true;
  const f = fixture({ minutes: 30, addresses: [address('1')], refresh: async () => ({ ok: !fail }) });
  await f.api.run();
  fail = false;
  f.advance(60000); await f.worker().run();
  assert.equal(f.refreshed().length, 2);
  assert.equal(f.data['automatic-refresh-attempts']['1'], undefined);
  f.advance(60000); await f.worker().run();
  assert.equal(f.refreshed().length, 2);
  assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 31 * 60000);
});

test('the retry minute starts after a slow failed read finishes', async () => {
  const f = fixture({ addresses: [address('1')], refresh: async () => { f.advance(20000); return { ok: false }; } });
  await f.api.run();
  assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 80000);
  f.advance(59999); await f.worker().run();
  assert.equal(f.refreshed().length, 1);
  f.advance(1); await f.worker().run();
  assert.equal(f.refreshed().length, 2);
});

test('successfully loaded lists with a missing address part do not trigger minute retries', async () => {
  for (const missingField of ['city', 'street', 'house']) {
    const f = fixture({ minutes: 30, addresses: [address('22')], refresh: async () => ({ ok: false, missingField }) });
    await f.api.run();
    assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 30 * 60000);
    f.advance(60000); await f.worker().run();
    assert.equal(f.refreshed().length, 1, missingField);
    f.advance(29 * 60000); await f.worker().run();
    assert.equal(f.refreshed().length, 2, 'Recheck on the next normal cycle');
    assert.equal(f.data['automatic-refresh-attempts']['22'].count, 1);
  }
});

test('rechecks a confirmed emergency at the normal interval', async () => {
  const f = fixture({ minutes: 30, addresses: [address('22')], refresh: async () => ({ ok: false, emergency: true }) });
  await f.api.run();
  assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 30 * 60000);
  f.advance(60000); await f.worker().run();
  assert.equal(f.refreshed().length, 1);
  f.advance(29 * 60000); await f.worker().run();
  assert.equal(f.refreshed().length, 2);
});

test('uses each address own tab before borrowing other tabs in the same region', async () => {
  const items = [address('1'), address('2')];
  const f = fixture({ addresses: items, tabs: [tab(7), tab(8)], states: { 7: { fields: items[1] }, 8: { fields: items[0] } } });
  await Promise.all([f.api.run(), f.api.run()]);
  assert.deepEqual(f.refreshed(), [[7, '2'], [8, '1']]);
  assert.equal(f.calls.some(([type]) => type === 'navigate'), false);
  assert.equal(f.state.get(7).fields.id, '2');
  assert.equal(f.state.get(8).fields.id, '1');
});

test('borrows a same-region page and leaves the last loaded address selected', async () => {
  const items = [address('1', 'krem', now), address('2')];
  const f = fixture({ addresses: items, tabs: [tab(9, 'oem'), tab(7)] });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '2']]);
  assert.equal(f.calls.some(([type]) => type === 'navigate'), false);
  assert.equal(f.state.get(7).fields.house, '2');
});

test('changes region only as a last fallback and stays on the loaded region', async () => {
  const f = fixture({ addresses: [address('1', 'krem', now), address('2', 'oem')], tabs: [tab(7)] });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '2']]);
  assert.deepEqual(f.calls.filter(([type]) => type === 'navigate').map(([, id, url]) => [id, url]),
    [[7, 'https://www.dtek-oem.com.ua/ua/shutdowns']]);
  assert.equal(f.state.get(7).fields.house, '2');
  assert.equal(f.data[f.api.key(7)], undefined);
  assert.deepEqual(f.warnings, []);
});

test('creates an inactive temporary tab and closes it after refreshing every overdue address', async () => {
  const f = fixture({ tabs: [{ id: 10, url: 'https://example.org/', active: true }],
    addresses: [address('1'), address('2', 'oem')] });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[99, '1'], [99, '2']]);
  assert.deepEqual(f.calls.filter(([type]) => type === 'create'), [['create', { url: 'about:blank', active: false }]]);
  assert.deepEqual(f.calls.filter(([type]) => type === 'remove'), [['remove', 99]]);
  assert.equal(f.open[0].url, 'https://example.org/');
  assert.equal(f.open[0].active, true);
  assert.equal(f.data['automatic-refresh-owned:99'], undefined);
  assert.equal(f.data[f.api.key(99)], undefined);
  assert.deepEqual(f.warnings, []);
});

test('keeps a temporary tab if the user visits it, even after switching away again', async () => {
  const f = fixture({ tabs: [], refresh: async ({ api }) => {
    await api.activated(99);
    return { ok: true };
  } });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[99, '1'], [99, '2']]);
  assert.equal(f.calls.some(([type]) => type === 'remove'), false);
  assert.equal(f.open.length, 1);
});

test('blocked tab creation leaves an actionable issue for each overdue address', async () => {
  const f = fixture({ tabs: [], createBlocked: true });
  await f.api.run();
  for (const item of f.addresses) {
    assert.equal(f.data['automatic-refresh-issue:' + item.id].observedAt, null);
  }
  assert.deepEqual(f.refreshed(), []);
});

test('reloads a frozen tab without activating it and leaves existing tabs open', async () => {
  const f = fixture(); f.open[0].frozen = true;
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2']]);
  assert.equal(f.calls.some(([type]) => ['create', 'remove'].includes(type)), false);
  assert.equal(f.open[0].active, false);
});

test('a tab that stays frozen exposes issues and resumes after the user opens it', async () => {
  const f = fixture({ staysFrozen: true }); f.open[0].frozen = true;
  await f.api.run();
  assert.deepEqual(f.refreshed(), []);
  assert.ok(f.data['automatic-refresh-issue:1']);
  assert.ok(f.data['automatic-refresh-issue:2']);
  f.open[0].frozen = false;
  await f.api.activated(7);
  await f.api.run(true);
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2']]);
  assert.equal(f.data['automatic-refresh-issue:1'], undefined);
  assert.equal(f.data['automatic-refresh-issue:2'], undefined);
});

test('does not bypass an exact address tab that is currently being edited', async () => {
  const items = [address('1'), address('2', 'krem', now)];
  const f = fixture({ addresses: items, tabs: [tab(7), tab(8)], states: { 7: { fields: items[0], editing: true }, 8: { fields: items[1] } } });
  await f.api.run(); assert.deepEqual(f.refreshed(), []);
  f.state.get(7).editing = false; await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1']]);
});

test('busy selection, editing in another copy and an address draft defer automatic refresh', async () => {
  for (const options of [{ states: { 7: { busy: true } } }, { states: { 7: { owner: false, editing: true } } }, { draft: true }]) {
    const f = fixture(options); await f.api.run();
    assert.deepEqual(f.refreshed(), []);
    assert.equal(f.calls.some(([type]) => ['reload', 'navigate'].includes(type)), false);
  }
});

test('a copy re-enabled without a content script refreshes overdue schedules in a temporary tab', async () => {
  const f = fixture({ addresses: [address('1'), address('2', 'oem'), address('3', 'krem', now)],
    session: { 'address-for-tab:7': { id: '1', region: 'krem' } } });
  f.state.delete(7);
  await f.api.configure();
  assert.equal(f.alarms.get(f.api.alarmName).scheduledTime, now + 60000);
  f.advance(60000);
  await f.worker().run();
  assert.deepEqual(f.refreshed(), [[99, '1'], [99, '2']]);
  assert.equal(f.calls.some(([type, id]) => ['reload', 'navigate', 'remove'].includes(type) && id === 7), false);
  assert.deepEqual(f.calls.filter(([type]) => type === 'create'), [['create', { url: 'about:blank', active: false }]]);
  assert.equal(f.data['automatic-refresh-owned:99'], undefined);
  assert.equal(f.data[f.api.key(99)], undefined);
  assert.deepEqual(f.warnings, []);
});

test('another copy owning the exact-address tab does not block this copy’s schedule updates', async () => {
  const f = fixture({ addresses: [address('1')], states: { 7: { owner: false } } });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[99, '1']]);
  assert.equal(f.calls.some(([type, id]) => ['reload', 'navigate', 'remove'].includes(type) && id === 7), false);
  assert.equal(f.state.get(7).owner, false);
  assert.deepEqual(f.calls.filter(([type]) => type === 'remove'), [['remove', 99]]);
});

test('hidden-site failures retry on the same schedule and do not block other addresses', async () => {
  const f = fixture({ refresh: async () => ({ ok: false }) });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2']]);
  await f.worker().run();
  assert.equal(f.refreshed().length, 2);
  f.advance(60000); await f.worker().run();
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2'], [7, '1'], [7, '2']]);
  assert.equal(f.calls.filter(([type]) => type === 'reload').length, 4);
  assert.equal(f.data[f.api.key(7)], undefined);
});

test('discarded exact-address tabs reload in the background without borrowing another page', async () => {
  const items = [address('1'), address('2', 'krem', now)];
  const f = fixture({ addresses: items, tabs: [tab(7), tab(8)], states: { 8: { fields: items[1] } },
    session: { 'address-for-tab:7': { id: '1', region: 'krem' } } });
  f.open[0].discarded = true;
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1']]);
  assert.deepEqual(f.calls.filter(([type]) => type === 'reload'), [['reload', 7]]);
  assert.equal(f.open[0].active, false);
  assert.equal(f.data[f.api.key(7)], undefined);
  assert.deepEqual(f.warnings, []);
});

test('manual cancellation during a batch prevents subsequent selections and does not recreate the job', async () => {
  const f = fixture({ refresh: async ({ api }) => { await api.cancel(7); return { ok: true }; } });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1']]);
  assert.equal(f.data[f.api.key(7)], undefined);
});

test('disabled refresh does not query or change tabs', async () => {
  const f = fixture({ minutes: 0 }); await f.api.run();
  assert.equal(f.calls.some(([type]) => ['query', 'reload', 'navigate'].includes(type)), false);
});

test('does not reselect an address already refreshed by the newly loaded document', async () => {
  const f = fixture({ bootstrap: true }); await f.api.run();
  assert.deepEqual(f.refreshed(), []);
  assert.equal(f.addresses[0].schedule.observedAt, now);
  assert.equal(f.addresses[1].schedule.observedAt, now);
});

test('fresh shared data never skips selection when the document shows a different building', async () => {
  const f = fixture({ addresses: [address('20')], bootstrap: true, onLoad: ({ current }) => { current.fields.house = '22'; } });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '20']]);
  assert.equal(f.state.get(7).fields.house, '20');
});

test('a failed selection in the loaded document counts once and is retried on the next minute', async () => {
  const f = fixture({ addresses: [address('22')], onLoad: ({ current, saved }) => {
    current.fields = { ...saved, house: '' };
    current.lastResult = { addressId: saved.id, ok: false, notFound: true };
  } });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [], 'Do not repeat a failed bootstrap selection in the same attempt');
  assert.equal(f.calls.filter(([type]) => type === 'reload').length, 1);
  assert.equal(f.data['automatic-refresh-attempts']['22'].count, 1);
  f.advance(60000); await f.worker().run();
  assert.equal(f.calls.filter(([type]) => type === 'reload').length, 2);
  assert.equal(f.data['automatic-refresh-attempts']['22'].count, 2);
});

test('each address is bound before loading a fresh document, including discarded tabs', async () => {
  const seen = [];
  const addresses = [address('22', 'kem'), address('20', 'krem')];
  addresses[0].city = 'Київ'; addresses[0].street = 'Хрещатик'; addresses[1].street = 'Каштанова';
  const f = fixture({ addresses, tabs: [tab(7, 'kem')], bootstrap: true,
    onLoad: ({ saved }) => seen.push([saved.region, saved.street, saved.house]) });
  f.open[0].discarded = true;
  await f.api.run();
  assert.deepEqual(seen, [['kem', 'Хрещатик', '22'], ['krem', 'Каштанова', '20']]);
  assert.equal(f.open[0].url, 'https://www.dtek-krem.com.ua/ua/shutdowns');
  assert.equal(f.state.get(7).fields.house, '20');
});

test('waits for the new document instead of using the content script from before reload', async () => {
  const f = fixture({ delayedReload: true, refresh: async ({ message }) => {
    assert.match(message.pageToken, /:loaded$/); return { ok: true };
  } });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2']]);
  assert.deepEqual(f.warnings, []);
});

test('an unrelated manual navigation cancels a pending job', async () => {
  const f = fixture({ refresh: async () => ({ ok: false }) }); await f.api.run();
  f.open[0].url = 'https://example.org/'; await f.api.updated(7, { url: f.open[0].url });
  assert.equal(f.data[f.api.key(7)], undefined);
});

test('leaves the final saved address selected instead of restoring unsaved page fields', async () => {
  const original = { region: 'krem', city: 'Ірпінь', street: 'Соборна', house: '50' };
  const f = fixture({ states: { 7: { fields: original } } }); await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2']]);
  assert.equal(f.state.get(7).fields.house, '2');
  assert.deepEqual(plain(f.data['address-for-tab:7']), { id: '2', region: 'krem', pageToken: f.state.get(7).pageToken });
  assert.equal(f.calls.some(([, , message]) => message?.restore), false);
});

test('uses a temporary tab when another copy owns the same-region page without borrowing another region', async () => {
  const items = [address('1'), address('2', 'krem', now), address('3', 'oem', now)];
  const f = fixture({ addresses: items, tabs: [tab(7), tab(8, 'oem')],
    states: { 7: { fields: items[1], owner: false } } });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[99, '1']]);
  assert.equal(f.calls.some(([type, id]) => ['reload', 'navigate'].includes(type) && id !== 99), false);
  assert.deepEqual(f.calls.filter(([type]) => type === 'remove'), [['remove', 99]]);
});

test('region navigation can finish after tabs.update resolves with the previous document still open', async () => {
  const f = fixture({ addresses: [address('1', 'krem', now), address('2', 'oem')], delayedNavigation: true });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[7, '2']]);
  assert.equal(f.state.get(7).fields.house, '2');
  assert.deepEqual(f.warnings, []);
});

test('keeps the final region URL instead of restoring the original URL', async () => {
  const original = tab(7); original.url += '?view=day#today';
  const f = fixture({ addresses: [address('1', 'krem', now), address('2', 'oem')], tabs: [original] });
  await f.api.run();
  assert.equal(f.open[0].url, 'https://www.dtek-oem.com.ua/ua/shutdowns');
  assert.deepEqual(f.warnings, []);
});


test('worker restart remembers temporary tab ownership and closes the resumed tab', async () => {
  const f = fixture({ addresses: [address('1')], session: {
    'automatic-refresh:7': { version: 3, region: 'krem', remaining: ['1'] },
    'automatic-refresh-owned:7': true
  } });
  await f.worker().run();
  assert.deepEqual(f.refreshed(), [[7, '1']]);
  assert.deepEqual(f.calls.filter(([type]) => type === 'remove'), [['remove', 7]]);
});

test('visiting a temporary tab persists the decision to keep it across worker restart', async () => {
  const f = fixture({ session: { 'automatic-refresh-owned:7': true } });
  await f.api.activated(7);
  f.data['automatic-refresh:7'] = { version: 3, region: 'krem', remaining: ['1', '2'] };
  await f.worker().run();
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2']]);
  assert.equal(f.calls.some(([type]) => type === 'remove'), false);
});

test('resumes a temporary tab interrupted before its first DTEK navigation', async () => {
  const f = fixture({ tabs: [{ id: 7, url: 'about:blank', active: false }], session: {
    'automatic-refresh:7': { version: 3, region: 'krem', remaining: ['1', '2'], creating: true },
    'automatic-refresh-owned:7': true
  } });
  await f.worker().run();
  assert.deepEqual(f.refreshed(), [[7, '1'], [7, '2']]);
  assert.deepEqual(f.calls.filter(([type]) => type === 'remove'), [['remove', 7]]);
});

test('delayed initial navigation waits for the new background document', async () => {
  const f = fixture({ tabs: [], delayedNavigation: true });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[99, '1'], [99, '2']]);
  assert.equal(f.calls.some(([type]) => type === 'remove'), true);
  assert.deepEqual(f.warnings, []);
});


test('a newly created blank tab can omit its URL without the tabs permission', async () => {
  const f = fixture({ tabs: [], hideBlankUrl: true, delayedNavigation: true });
  await f.api.run();
  assert.deepEqual(f.refreshed(), [[99, '1'], [99, '2']]);
  assert.deepEqual(f.warnings, []);
});

test('failed initial navigation closes the temporary blank tab and offers manual opening', async () => {
  const f = fixture({ tabs: [], hideBlankUrl: true, navigationBlocked: true });
  await f.api.run();
  assert.deepEqual(f.refreshed(), []);
  assert.equal(f.open.length, 0);
  assert.ok(f.data['automatic-refresh-issue:1']);
  assert.ok(f.data['automatic-refresh-issue:2']);
});
