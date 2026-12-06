const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = ['dtek-sites.js', 'address-setup.js'].map(file => readFileSync(require.resolve('../' + file), 'utf8')).join('\n');
const fields = { region: 'krem', city: 'Обухів', street: '', house: '' };
const target = 'https://www.dtek-krem.com.ua/ua/shutdowns';
function setup(url = 'https://example.com/', options = {}) {
  const session = {};
  const calls = [];
  const chrome = {
    storage: { session: {
      async get() { return structuredClone(session); },
      async set(value) { Object.assign(session, structuredClone(value)); },
      async remove(key) { delete session[key]; }
    } },
    tabs: {
      async query() { return [{ id: 7, url }]; },
      async create(value) { calls.push({ create: structuredClone(value) }); return { id: 9 }; },
      async update(id, value) { if (options.fail) throw new Error('Navigation failed'); calls.push({ update: id, ...value }); },
      async reload(id) { calls.push({ reload: id }); },
      async remove(id) { calls.push({ remove: id }); },
      async get(id) { return { id, windowId: 3, active: options.active !== false }; }
    },
    windows: { async get() { return { focused: options.focused !== false }; } },
    action: { async openPopup(value) { calls.push({ popup: structuredClone(value) }); } }
  };
  const api = vm.runInNewContext(source + '\nAddressSetup;', { URL, chrome,
    AddressNavigation: { async forget(id) { calls.push({ forget: id }); } } });
  return { api, session, calls };
}

test('confirming a regional website preserves unrelated tabs and persists the form before navigation', async () => {
  const p = setup();
  const id = await p.api.open(fields);
  assert.equal(id, 9);
  assert.deepEqual(p.calls, [{ create: { url: 'about:blank' } }, { update: 9, url: target }]);
  assert.deepEqual(p.session[p.api.key], { fields, tabId: 9, resume: true, reopen: true });
});

test('draft lookup results survive reopening but cannot overwrite another draft or tab', async () => {
  const p = setup(target);
  await p.api.write(fields, 7);
  assert.equal(await p.api.saveLookupResult(8, target, fields, 'city'), false);
  assert.equal(await p.api.saveLookupResult(7, target, { ...fields, city: 'Ірпінь' }, 'city'), false);
  assert.equal(await p.api.saveLookupResult(7, target, fields, 'city'), true);
  await p.api.write(fields, 7);
  assert.equal((await p.api.read()).lookupIssue.field, 'city');
  await p.api.saveLookupResult(7, target, fields, null);
  assert.equal((await p.api.read()).lookupIssue, undefined);
});

test('confirmation reuses another regional DTEK tab and reloads an already open target', async () => {
  const p = setup('https://www.dtek-oem.com.ua/ua/shutdowns');
  await p.api.open(fields);
  assert.deepEqual(p.calls, [{ update: 7, url: target }]);
  const same = setup(target); await same.api.open(fields);
  assert.deepEqual(same.calls, [{ reload: 7 }]);
});

test('only the associated regional page receives a draft and reopens the form once', async () => {
  const p = setup(target);
  await p.api.open(fields); p.calls.length = 0;
  assert.equal(await p.api.forPage(8, target), null);
  assert.equal(await p.api.forPage(7, 'https://www.dtek-oem.com.ua/ua/shutdowns'), null);
  await p.api.ready({ tab: { id: 7 }, url: target });
  await p.api.ready({ tab: { id: 7 }, url: target });
  assert.deepEqual(p.calls, [{ popup: { windowId: 3 } }]);
  assert.equal(p.session[p.api.key].resume, true);
  assert.equal(p.session[p.api.key].reopen, false);
});

test('background pages do not interrupt the user with the form', async () => {
  for (const options of [{ active: false }, { focused: false }]) {
    const p = setup(target, options); await p.api.open(fields); p.calls.length = 0;
    await p.api.ready({ tab: { id: 7 }, url: target });
    assert.deepEqual(p.calls, []);
  }
});

test('navigation failure restores the previous draft and removes a newly created blank tab', async () => {
  const p = setup('https://example.com/', { fail: true });
  await p.api.write(fields, 7);
  const original = structuredClone(p.session);
  await assert.rejects(p.api.open({ ...fields, region: 'oem' }), /Navigation failed/);
  assert.deepEqual(p.session, original);
  assert.equal(p.calls.at(-1).remove, 9);
});

test('changing region drops the previous tab association, while editing fields retains it', async () => {
  const p = setup();
  await p.api.write(fields, 7);
  await p.api.write({ ...fields, street: 'Миру' });
  assert.equal((await p.api.read()).tabId, 7);
  await p.api.write({ ...fields, region: 'oem' });
  assert.equal((await p.api.read()).tabId, null);
  await p.api.clear();
  assert.equal(await p.api.read(), null);
});


test('opening and updating an editing draft retains its identity and revision separately from saved data', async () => {
  const p = setup(target);
  const editing = { editingId: 'saved-address', editingRevision: 4 };
  await p.api.open(fields, editing);
  assert.equal((await p.api.read()).editingId, 'saved-address');
  const changed = { ...fields, street: 'Нова' };
  await p.api.write(changed, undefined, editing);
  assert.equal((await p.api.read()).editingRevision, 4);
  assert.equal((await p.api.read()).tabId, 7);
  await p.api.write(changed);
  assert.equal((await p.api.read()).editingId, undefined);
  assert.equal((await p.api.read()).tabId, null);
});

test('opening a staged edit without repeated metadata preserves the editing mode', async () => {
  const p = setup();
  const editing = { editingId: 'saved-address', editingRevision: 4 };
  await p.api.write(fields, undefined, editing);
  await p.api.open(fields);
  const restored = await p.api.read();
  assert.equal(restored.editingId, editing.editingId);
  assert.equal(restored.editingRevision, editing.editingRevision);
});

test('navigation cannot turn a staged edit into an addition by replacing the shared draft', async () => {
  const p = setup();
  const editing = { editingId: 'saved-address', editingRevision: 4 };
  await p.api.write(fields, undefined, editing);
  // A worker that only knows about address fields can replace this record.
  p.session[p.api.key] = { fields: structuredClone(fields), tabId: 9, resume: true, reopen: true };
  const restored = await p.api.read();
  assert.equal(restored.editingId, editing.editingId);
  assert.equal(restored.editingRevision, editing.editingRevision);
});


test('clearing or explicitly replacing an editing draft also clears its navigation intent', async () => {
  const p = setup();
  const editing = { editingId: 'saved-address', editingRevision: 4 };
  await p.api.write(fields, undefined, editing);
  await p.api.write(fields);
  assert.equal((await p.api.read()).editingId, undefined);
  await p.api.open(fields, editing);
  await p.api.clear();
  assert.equal(p.session[p.api.contextKey], undefined);
  assert.equal(await p.api.read(), null);
});
