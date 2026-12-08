const { fixtureState } = require('./storage-fixture.cjs');
const { i18nFixtureSource } = require('./i18n-fixture.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = ['dtek-sites.js', 'dtek-schedule.js', 'address-identity.js', 'address-settings.js', 'address-navigation.js']
  .map(file => readFileSync(require.resolve('../' + file), 'utf8')).join('\n');
const address = { id: 'second', region: 'oem', city: 'Тестове місто', street: 'Тестова', house: '12' };
const first = { ...address, id: 'first', house: '1' };
const target = 'https://www.dtek-oem.com.ua/ua/shutdowns';
const key = id => `address-for-tab:${id}`;

function page(tab, initial = {}, otherTabs = []) {
  const calls = [];
  const session = structuredClone(initial);
  const addresses = [first, address];
  const selected = [];
  const pageFields = new Map();
  const chrome = { storage: {
    local: { async get() { return { scheduleData: fixtureState(addresses) }; } },
    session: {
      async get() { return structuredClone(session); },
      async set(value) { Object.assign(session, structuredClone(value)); },
      async remove(name) { delete session[name]; }
    }
  }, runtime: { id: 'fixture', async sendMessage(message) { calls.push(message); return { ok: true }; } },
  windows: { async update(id, options) { calls.push({ type: 'focus-window', id, ...options }); } }, tabs: {
    async sendMessage(id, message) {
      if (message.type === 'read-address-page') { calls.push({ type: 'read', id }); return pageFields.has(id) ? { ok: true, fields: structuredClone(pageFields.get(id)), queue: pageFields.get(id).queue } : { ok: false }; }
      if (message.type === 'view-address-page') {
        calls.push({ type: 'view', id, address: structuredClone(message.address) });
        selected.push(await api.forTab(id, [tab, ...otherTabs].find(item => item?.id === id).url));
        return { ok: true };
      }
      calls.push({ type: 'claim', id, message: structuredClone(message) }); return { ok: true, pageToken: 'old-document' }; },
    async query(options) { return [...(tab ? [tab] : []), ...(options.active ? [] : otherTabs)]; },
    async create(options) { calls.push({ type: 'create', ...options }); return { id: 9 }; },
    async update(id, options) {
      calls.push({ type: 'update', id, ...options });
      if (options.url) selected.push(await api.forTab(id, options.url));
    },
    async reload(id) {
      calls.push({ type: 'reload', id });
      selected.push(await api.forTab(id, [tab, ...otherTabs].find(item => item?.id === id).url));
    },
    async remove(id) { calls.push({ type: 'remove', id }); }
  } };
  const api = vm.runInNewContext(i18nFixtureSource() + '\n' + source + '\nAddressNavigation;', { URL, URLSearchParams, chrome, console, setTimeout, clearTimeout });
  return { api, calls, session, selected, chrome, addresses, pageFields };
}

test('opens a clean URL and stores the selection before a new page can read it', async () => {
  const p = page({ id: 1, url: 'https://example.com' });
  await p.api.navigate(address);
  assert.deepEqual(p.calls, [
    { type: 'create', url: 'about:blank', active: false }, { type: 'update', id: 9, url: target }
  ]);
  assert.equal(p.selected[0].id, address.id);
  assert.deepEqual(p.session[key(9)], { id: address.id, region: address.region, pending: true, previousPageToken: null });
  assert.equal(new URL(p.calls[1].url).hash, '');
  assert.equal(new URL(p.calls[1].url).search, '');
});

test('reuses a current DTEK tab even for a different region', async () => {
  const p = page({ id: 4, url: 'https://www.dtek-krem.com.ua/ua/shutdowns' });
  await p.api.navigate(address);
  assert.deepEqual(p.calls, [{ type: 'update', id: 4, url: target }]);
  assert.equal(p.selected[0].id, address.id);
});

test('refreshing from an unrelated page reloads an existing DTEK tab without activating it', async () => {
  const p = page({ id: 1, windowId: 2, url: 'https://example.com' }, {},
    [{ id: 4, windowId: 2, url: target, active: false }]);
  await p.api.navigate(address);
  assert.deepEqual(p.calls, [
    { type: 'claim', id: 4, message: { type: 'claim-address-page' } },
    { type: 'reload', id: 4 }
  ]);
  assert.equal(p.selected[0].id, address.id);
  assert.equal(p.session[key(1)], undefined);
});

test('prefers an existing tab of the requested region without focusing its window', async () => {
  const p = page({ id: 1, windowId: 2, url: 'https://example.com' }, {}, [
    { id: 3, windowId: 2, url: 'https://www.dtek-krem.com.ua/ua/shutdowns' },
    { id: 4, windowId: 5, url: target }
  ]);
  await p.api.navigate(address);
  assert.deepEqual(p.calls, [
    { type: 'claim', id: 4, message: { type: 'claim-address-page' } },
    { type: 'reload', id: 4 }
  ]);
});

test('prefers a matching tab in the current window when several windows have DTEK open', async () => {
  const p = page({ id: 1, windowId: 2, url: 'https://example.com' }, {}, [
    { id: 3, windowId: 5, url: target }, { id: 4, windowId: 2, url: target }
  ]);
  await p.api.navigate(address);
  assert.equal(p.calls[0].id, 4);
  assert.equal(p.calls.some(call => call.active === true), false);
  assert.equal(p.calls.some(call => call.type === 'create' || call.type === 'focus-window'), false);
});

test('reuses an inactive DTEK tab of another region when there is no matching regional tab', async () => {
  const p = page({ id: 1, windowId: 2, url: 'https://example.com' }, {},
    [{ id: 4, windowId: 2, url: 'https://www.dtek-krem.com.ua/ua/shutdowns' }]);
  await p.api.navigate(address);
  assert.deepEqual(p.calls, [
    { type: 'update', id: 4, url: target }
  ]);
  assert.equal(p.selected[0].id, address.id);
});

test('selecting another address on the same clean URL stores it before reloading', async () => {
  const p = page({ id: 4, url: target }, { [key(4)]: { id: first.id, region: first.region } });
  await p.api.navigate(address);
  assert.deepEqual(p.calls, [{ type: 'claim', id: 4, message: { type: 'claim-address-page' } },
    { type: 'reload', id: 4 }]);
  assert.equal(p.selected[0].id, address.id);
  assert.equal((await p.api.forTab(4, target)).id, address.id);
});

test('clicking the same address again reloads the page with its selection', async () => {
  const p = page({ id: 4, url: target }, { [key(4)]: { id: address.id, region: address.region } });
  await p.api.navigate(address);
  assert.deepEqual(p.calls, [{ type: 'claim', id: 4, message: { type: 'claim-address-page' } },
    { type: 'reload', id: 4 }]);
  assert.equal(p.selected[0].id, address.id);
});

test('old service fragments still trigger a reload rather than a fragment-only navigation', async () => {
  const p = page({ id: 4, url: target + '#ua-shutdowns-address=first' });
  await p.api.navigate(address);
  assert.deepEqual(p.calls, [{ type: 'claim', id: 4, message: { type: 'claim-address-page' } },
    { type: 'reload', id: 4 }]);
  assert.equal(p.selected[0].id, address.id);
});

test('reuses non-www DTEK tabs and other pages of the regional site', async () => {
  const p = page({ id: 4, url: 'https://dtek-dem.com.ua/ua' });
  await p.api.navigate(address);
  assert.deepEqual(p.calls, [{ type: 'update', id: 4, url: target }]);
});

test('preserves unrelated tabs, lookalike hosts and tabs with unavailable URLs', async () => {
  for (const tab of [{ id: 4, url: 'https://www.dtek-oem.com.ua.evil.example' }, { id: 4 }, undefined]) {
    const p = page(tab);
    await p.api.navigate(address);
    assert.equal(p.calls[0].type, 'create');
    assert.equal(p.calls[1].id, 9);
  }
});

test('an unassigned legacy address cannot open a guessed operator site', async () => {
  const p = page();
  await assert.rejects(p.api.navigate({ ...address, region: '' }), /оберіть регіон/);
  assert.equal(p.calls.length, 0);
});

test('multiple tabs keep independent selections and deleted selections never fall back', async () => {
  const p = page(null, {
    [key(4)]: { id: first.id, region: first.region },
    [key(5)]: { id: address.id, region: address.region }
  });
  assert.equal((await p.api.forTab(4, target)).id, first.id);
  assert.equal((await p.api.forTab(5, target)).id, address.id);
  p.addresses.pop();
  assert.equal(await p.api.forTab(5, target), null);
  assert.equal((await p.api.forTab(4, target)).id, first.id);
});

test('manual pages use the regional default and region mismatches never use another region address', async () => {
  const p = page(null, { [key(4)]: { id: 'different', region: 'krem' } });
  assert.equal((await p.api.forTab(4, target)).id, first.id);
  assert.equal((await p.api.forTab(5, target)).id, first.id);
  assert.equal(await p.api.forTab(5, 'https://example.com'), null);
});

test('manual pages use the first address in saved order for every regional site', async () => {
  const regions = ['kem', 'krem', 'dnem', 'oem', 'dem'];
  const p = page();
  const regional = (region, suffix) => ({ ...first, id: `${region}-${suffix}`, region,
    city: region === 'kem' ? 'Київ' : first.city, house: suffix === 'first' ? '1' : '2' });
  // Interleave regions: the global first address is not every region's default.
  p.addresses.splice(0, p.addresses.length,
    ...regions.map(region => regional(region, 'first')),
    ...regions.map(region => regional(region, 'second')));
  for (const [index, region] of regions.entries()) {
    for (const host of [`dtek-${region}.com.ua`, `www.dtek-${region}.com.ua`]) {
      const url = `https://${host}/ua/shutdowns`;
      assert.equal((await p.api.forTab(index + 10, url)).id, `${region}-first`);
    }
  }
  // Future list reordering must change defaults without a separate preferred ID.
  p.addresses.reverse();
  for (const [index, region] of regions.entries()) {
    const url = `https://www.dtek-${region}.com.ua/ua/shutdowns`;
    assert.equal((await p.api.forTab(index + 10, url)).id, `${region}-second`);
  }
  p.addresses.splice(0, p.addresses.length);
  assert.equal(await p.api.forTab(10, target), null);
});

test('migrates old link selections once and keeps a newer internal selection', async () => {
  const p = page();
  assert.equal((await p.api.forTab(4, target, address.id)).id, address.id);
  assert.equal((await p.api.forTab(4, target, first.id)).id, address.id);
  assert.equal((await p.api.forTab(4, target)).id, address.id);
  assert.equal(await p.api.forTab(5, target, 'deleted'), null);
});

test('failed navigation restores the old selection without changing another tab', async () => {
  const initial = { [key(4)]: { id: first.id, region: first.region }, [key(8)]: { id: 'other', region: 'kem' } };
  const p = page({ id: 4, url: target }, initial);
  p.chrome.tabs.reload = async () => { throw new Error('Reload failed'); };
  await assert.rejects(p.api.navigate(address), /Reload failed/);
  assert.deepEqual(p.session, initial);
});

test('storage failures prevent page loading and close only a newly created blank tab', async () => {
  for (const tab of [undefined, { id: 4, url: target }]) {
    const p = page(tab);
    p.chrome.storage.session.set = async () => { throw new Error('Storage unavailable'); };
    await assert.rejects(p.api.navigate(address), /Storage unavailable/);
    assert.deepEqual(p.calls.map(c => c.type), tab ? [] : ['create', 'remove']);
  }
});

test('closed tab cleanup removes only that tab selection', async () => {
  const p = page(null, { [key(4)]: { id: first.id }, [key(5)]: { id: address.id } });
  await p.api.forget(4);
  assert.equal(p.session[key(4)], undefined);
  assert.equal(p.session[key(5)].id, address.id);
});

test('popup delegates opening to the worker and reports its errors', async () => {
  const p = page();
  await p.api.open(address);
  assert.equal(p.calls[0].type, 'open-address');
  assert.equal(p.calls[0].addressId, address.id);
  p.chrome.runtime.sendMessage = async () => ({ ok: false, error: 'Worker navigation failed' });
  await assert.rejects(p.api.open(address), /Worker navigation failed/);
});

test('navigation intent is consumed by the new document only and never returns on later reloads', async () => {
  const p = page({ id: 4, url: target });
  await p.api.navigate(address);
  assert.equal(await p.api.takeOwnership(4, target, 'old-document'), false);
  assert.equal(await p.api.takeOwnership(4, 'https://www.dtek-krem.com.ua/ua/shutdowns', 'new-document'), false);
  assert.equal(await p.api.takeOwnership(4, target, 'new-document'), true);
  assert.equal(await p.api.takeOwnership(4, target, 'later-document'), false);
  assert.deepEqual(p.session[key(4)], { id: address.id, region: address.region, pageToken: 'new-document' });
});

test('manual refresh reloads sleeping tabs without messaging or activating them', async () => {
  for (const sleep of [{ discarded: true }, { frozen: true }]) {
    const p = page({ id: 1, windowId: 2, url: 'https://example.com' }, {},
      [{ id: 4, windowId: 5, url: target, active: false, ...sleep }]);
    p.chrome.tabs.sendMessage = async () => { assert.fail('A sleeping document cannot answer messages'); };
    await p.api.navigate(address);
    assert.deepEqual(p.calls, [{ type: 'reload', id: 4 }]);
    assert.equal(p.selected[0].id, address.id);
    assert.equal(p.session[key(4)].pending, true);
  }
});

test('new-address setup can still open its form in a foreground tab', async () => {
  const p = page({ id: 1, url: 'https://example.com' });
  await p.api.navigate(address, { showAddresses: true });
  assert.equal(p.calls[0].active, true);
});


test('explicit refresh recovery activates and reloads an existing frozen DTEK tab', async () => {
  const p = page({ id: 1, windowId: 3, url: 'https://example.com/' }, {},
    [{ id: 7, windowId: 3, url: target, active: false, frozen: true }]);
  await p.api.navigate(address, { activate: true });
  assert.deepEqual(p.calls, [
    { type: 'update', id: 7, active: true },
    { type: 'focus-window', id: 3, focused: true },
    { type: 'reload', id: 7 }
  ]);
  assert.equal(p.selected[0].id, address.id);
});


test('viewing an address prefers its existing page over a different address in the active DTEK tab', async () => {
  const p = page({ id: 1, windowId: 3, url: target }, {}, [
    { id: 7, windowId: 5, url: target, active: false }
  ]);
  p.pageFields.set(1, first);
  p.pageFields.set(7, address);
  await p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true });
  assert.ok(p.calls.some(call => call.type === 'update' && call.id === 7 && call.active === true));
  assert.ok(p.calls.some(call => call.type === 'focus-window' && call.id === 5 && call.focused));
  assert.equal(p.calls.some(call => call.type === 'reload'), false);
  assert.equal(p.calls.some(call => call.type === 'reload' && call.id === 1), false);
  assert.equal(p.selected[0].id, address.id);
});

test('viewing a sleeping address uses its remembered tab before another region', async () => {
  const p = page({ id: 1, windowId: 3, url: 'https://www.dtek-krem.com.ua/ua/shutdowns' },
    { 'address-for-tab:7': { id: address.id, region: address.region } },
    [{ id: 7, windowId: 3, url: target, active: false, discarded: true }]);
  await p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true });
  assert.equal(p.calls.some(call => call.type === 'reload'), false);
  assert.equal(p.calls.some(call => call.type === 'create'), false);
  assert.ok(p.calls.some(call => call.type === 'update' && call.id === 7 && call.active));
  assert.equal(p.session[key(7)].pending, true);
});


test('viewing preserves the current schedule URL and document, including query and hash', async () => {
  const url = target + '?view=day#today';
  const p = page({ id: 7, windowId: 3, url });
  p.pageFields.set(7, address);
  await p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true });
  assert.equal(p.calls.some(call => call.type === 'reload' || call.url), false);
  assert.equal(p.calls.some(call => call.type === 'claim'), false);
  assert.equal(p.session[key(7)].pending, undefined);
  assert.equal(p.selected[0].id, address.id);
  assert.ok(p.calls.some(call => call.type === 'view' && call.id === 7));
});

test('viewing another region changes the URL and binds the address before loading', async () => {
  const p = page({ id: 7, windowId: 3, url: 'https://www.dtek-krem.com.ua/ua/shutdowns' });
  await p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true });
  assert.ok(p.calls.some(call => call.type === 'update' && call.url === target));
  assert.equal(p.calls.some(call => call.type === 'reload'), false);
  assert.equal(p.selected[0].id, address.id);
});

test('viewing never silently reloads an existing page when its content script cannot answer', async () => {
  const p = page({ id: 7, windowId: 3, url: target }, { [key(7)]: { id: 'first', region: 'oem' } });
  const original = structuredClone(p.session);
  p.chrome.tabs.sendMessage = async () => { throw Error('Page unavailable'); };
  await assert.rejects(p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true }), /Page unavailable/);
  assert.equal(p.calls.some(call => call.type === 'reload' || call.url), false);
  assert.deepEqual(p.session, original);
});


test('viewing creates a selected tab when no DTEK page exists', async () => {
  const p = page({ id: 1, windowId: 3, url: 'https://example.com/' });
  await p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true });
  assert.ok(p.calls.some(call => call.type === 'create' && call.active));
  assert.ok(p.calls.some(call => call.type === 'update' && call.url === target));
  assert.equal(p.calls.some(call => call.type === 'reload'), false);
  assert.equal(p.selected[0].id, address.id);
});

test('a frozen page without a readable state can still be activated for viewing', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = page({ id: 7, windowId: 3, url: target }, { [key(7)]: { id: address.id, region: address.region } });
  const send = p.chrome.tabs.sendMessage;
  p.chrome.tabs.sendMessage = (id, message) => message.type === 'read-address-page' ? new Promise(() => {}) : send(id, message);
  const viewing = p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true });
  for (let index = 0; index < 100; index++) await Promise.resolve();
  t.mock.timers.tick(1500);
  await viewing;
  assert.ok(p.calls.some(call => call.type === 'update' && call.id === 7 && call.active));
  assert.equal(p.calls.some(call => call.type === 'reload'), false);
});

for (const viewScope of ['city', 'queue']) {
  test(`${viewScope} viewing prefers an already matching target even at another street`, async () => {
    const p = page({ id: 1, windowId: 3, url: target }, {}, [{ id: 7, windowId: 5, url: target }]);
    p.pageFields.set(1, { ...address, city: 'Інше місто', queue: '2.1' });
    p.pageFields.set(7, { ...address, street: 'Інша', house: '99', queue: '1.1' });
    await p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true, viewScope, viewQueue: '1.1' });
    assert.ok(p.calls.some(call => call.type === 'update' && call.id === 7 && call.active));
    assert.equal(p.calls.some(call => call.type === 'reload' || call.url), false);
    assert.equal(p.session[key(7)].viewScope, viewScope);
  });
}

for (const viewScope of ['region', 'city', 'queue']) {
  test(`${viewScope} viewing persists its stopping point before loading another regional site`, async () => {
    const p = page({ id: 7, windowId: 3, url: 'https://www.dtek-krem.com.ua/ua/shutdowns' });
    await p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true, viewScope, viewQueue: '1.1' });
    assert.ok(p.calls.some(call => call.url === target));
    assert.equal(p.session[key(7)].viewScope, viewScope);
    assert.equal(p.session[key(7)].pending, true);
    if (viewScope === 'queue') assert.equal(p.session[key(7)].viewQueue, '1.1');
  });
}

test('regional viewing does not read address fields or reload the matching regional page', async () => {
  const p = page({ id: 7, windowId: 3, url: target });
  await p.api.navigate(address, { activate: true, preferAddress: true, viewOnly: true, viewScope: 'region' });
  assert.equal(p.calls.some(call => call.type === 'read' || call.type === 'reload' || call.url), false);
  assert.ok(p.calls.some(call => call.type === 'update' && call.id === 7 && call.active));
});
