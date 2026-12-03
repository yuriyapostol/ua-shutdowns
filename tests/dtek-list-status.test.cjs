const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
const source = readFileSync(require.resolve('../dtek-list-status.js'), 'utf8');

function page(streets = { 'м. Обухів': ['вул. Каштанова'] }) {
  const document = new EventTarget();
  const fields = { city: { value: 'м. Обухів' }, street: { value: 'вул. Каштанова' } };
  document.readyState = 'complete';
  document.getElementById = id => fields[id];
  const pending = [];
  const site = { streets, autocomplete() { return 'preserved'; }, ajax: {
    obj: { method: 'getHomeNum' },
    send(success, failure) { pending.push({ success, failure }); return pending.length; }
  } };
  vm.runInNewContext(source, { document, CustomEvent, DisconSchedule: site });
  return { site, fields, pending,
    read(field) {
      let result;
      const listener = event => { result = JSON.parse(event.detail); };
      document.addEventListener('ua-shutdowns-list-status', listener);
      document.dispatchEvent(new CustomEvent('ua-shutdowns-list-query', { detail: JSON.stringify({ requestId: 'test', field }) }));
      document.removeEventListener('ua-shutdowns-list-status', listener);
      return result;
    }
  };
}

test('reports complete static locality and street lists, including an empty list', () => {
  const p = page();
  assert.deepEqual(p.read('city').values, ['м. Обухів']);
  assert.deepEqual(p.read('street').values, ['вул. Каштанова']);
  p.site.streets['м. Обухів'] = [];
  assert.deepEqual(p.read('street'), { requestId: 'test', state: 'ready', values: [] });
  const kyiv = page(['вул. Хрещатик']);
  assert.deepEqual(kyiv.read('street').values, ['вул. Хрещатик']);
});

test('distinguishes a completed empty house list from loading and request failure', () => {
  const p = page();
  assert.equal(p.read('house_num').state, 'loading');
  assert.equal(p.site.ajax.send(() => p.site.autocomplete({ id: 'house_num' }, [])), 1);
  assert.equal(p.read('house_num').state, 'loading');
  p.pending[0].success({ result: true });
  assert.deepEqual(p.read('house_num'), { requestId: 'test', state: 'ready', values: [] });
  p.site.ajax.send(() => {}, () => {});
  p.pending[1].failure({ result: false });
  assert.equal(p.read('house_num').state, 'error');
  p.site.ajax.send(() => {});
  assert.equal(p.read('house_num').state, 'loading', 'A transport failure without a callback is not an empty successful list');
  p.site.autocomplete({ id: 'house_num' }, [22]);
  assert.equal(p.read('house_num').state, 'error', 'Malformed lists are not successful empty responses');
});

test('a delayed response for another street never confirms that the current building is absent', () => {
  const p = page();
  p.read('house_num');
  p.site.ajax.send(() => p.site.autocomplete({ id: 'house_num' }, ['20']));
  p.fields.street.value = 'вул. Миру';
  p.site.ajax.send(() => p.site.autocomplete({ id: 'house_num' }, ['22']));
  p.pending[0].success({ result: true });
  assert.equal(p.read('house_num').state, 'loading');
  p.pending[1].success({ result: true });
  assert.deepEqual(p.read('house_num').values, ['22']);
});
