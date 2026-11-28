const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(require.resolve('../page-ownership.js'), 'utf8');
const storageKey = 'ua-shutdowns:owner:/ua/shutdowns';

function page(session = new Map(), fragment = '', blockedStorage = false) {
  const document = new EventTarget();
  const attributes = new Map();
  document.documentElement = {
    getAttribute: name => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, value)
  };
  const location = { href: 'https://www.dtek-krem.com.ua/ua/shutdowns' + fragment };
  const timers = new Map();
  let nextTimer = 0;
  const copies = [];
  return {
    session, location, attributes,
    copy(id) {
      let alive = true;
      let losses = 0;
      const chrome = { runtime: { id, async sendMessage(message) {
        assert.equal(message.type, 'page-owner-alive');
        if (!alive) throw new Error('Extension context invalidated.');
        return { ok: true };
      } } };
      const owner = vm.runInNewContext(source + '\nnew PageOwnership(onLost);', {
        chrome, document, location, URL, URLSearchParams, Event, CustomEvent,
        crypto: require('node:crypto').webcrypto,
        onLost() { losses++; },
        history: { state: null, replaceState(_state, _title, url) { location.href = url; } },
        sessionStorage: {
          getItem(key) { if (blockedStorage === true) throw new Error('Blocked'); return session.get(key) ?? null; },
          setItem(key, value) { if (blockedStorage) throw new Error('Blocked'); session.set(key, value); }
        },
        setTimeout(fn) { const id = ++nextTimer; timers.set(id, fn); return id; },
        clearTimeout(id) { timers.delete(id); }
      });
      const copy = { owner, disable() { alive = false; }, get losses() { return losses; } };
      copies.push(copy);
      return copy;
    },
    async drain() {
      for (let step = 0; step < 20; step++) {
        for (let i = 0; i < 20; i++) await Promise.resolve();
        if (!timers.size) return;
        const [id, fn] = timers.entries().next().value;
        timers.delete(id); fn();
      }
      throw new Error('Ownership did not settle');
    }
  };
}

test('simultaneous copies elect one owner and an explicit claim is visible synchronously', async () => {
  const p = page();
  const a = p.copy('store'); const b = p.copy('local');
  const results = [a.owner.acquire(), b.owner.acquire()];
  await p.drain();
  assert.deepEqual(await Promise.all(results), [true, false]);
  assert.equal(JSON.parse(p.session.get(storageKey)).id, 'store');
  assert.equal(b.owner.claim(), true);
  assert.equal(a.owner.owns(), false);
  assert.equal(b.owner.owns(), true);
  assert.equal(JSON.parse(p.session.get(storageKey)).id, 'local');
  assert.ok(a.losses > 0);
});

test('reload remembers the last owner even if the other copy starts first', async () => {
  const session = new Map([[storageKey, 'local']]);
  const p = page(session);
  const a = p.copy('store');
  const pending = a.owner.acquire();
  const b = p.copy('local');
  await p.drain();
  assert.equal(await pending, false);
  assert.equal(b.owner.owns(), true);
  assert.equal(await b.owner.acquire(), true);
});

test('unavailable remembered owners fall back without stealing a concurrent explicit claim', async () => {
  const p = page(new Map([[storageKey, 'disabled']]));
  const a = p.copy('store'); const b = p.copy('local');
  const pending = a.owner.acquire();
  b.owner.claim();
  await p.drain();
  assert.equal(await pending, false);
  assert.equal(b.owner.owns(), true);
  const next = page(new Map([[storageKey, 'disabled']]));
  const fallback = next.copy('store');
  const acquired = fallback.owner.acquire(); await next.drain();
  assert.equal(await acquired, true);
  assert.equal(JSON.parse(next.session.get(storageKey)).id, 'store');
});

test('a disabled owner with surviving DOM listeners cannot acknowledge availability', async () => {
  const p = page();
  const a = p.copy('store'); a.owner.claim(); a.disable();
  const b = p.copy('local');
  const pending = b.owner.acquire(); await p.drain();
  assert.equal(await pending, true);
  assert.equal(b.owner.owns(), true);
});

test('pending aborted attempts do not claim ownership after their availability timeout', async () => {
  const p = page(new Map([[storageKey, 'disabled']]));
  const a = p.copy('store'); const controller = new AbortController();
  const pending = a.owner.acquire(controller.signal); controller.abort();
  await p.drain();
  assert.equal(await pending, false);
  assert.equal(p.attributes.size, 0);
});

test('explicit ownership changes neither the URL nor the document structure', async () => {
  const p = page(new Map([[storageKey, 'store']]), '#section=schedule');
  const a = p.copy('store'); const b = p.copy('local');
  b.owner.claim();
  assert.equal(a.owner.owns(), false);
  assert.equal(b.owner.owns(), true);
  assert.equal(p.attributes.size, 0);
  assert.equal(new URL(p.location.href).hash, '#section=schedule');
});

test('documents coordinate with blocked storage and separate tabs keep separate owners', async () => {
  const p = page(new Map(), '', true);
  const a = p.copy('store'); const b = p.copy('local');
  assert.equal(await a.owner.acquire(), true);
  const pending = b.owner.acquire(); await p.drain();
  assert.equal(await pending, false);
  const separate = page(); const other = separate.copy('local');
  assert.equal(await other.owner.acquire(), true);
  assert.equal(a.owner.owns(), true);
});


test('storage quota failures retain live coordination even when an old record remains readable', async () => {
  const p = page(new Map([[storageKey, 'disabled']]), '', 'writes-blocked');
  const a = p.copy('store');
  const pending = a.owner.acquire(); await p.drain();
  assert.equal(await pending, true);
  assert.equal(a.owner.owns(), true);
  const b = p.copy('local');
  const other = b.owner.acquire(); await p.drain();
  assert.equal(await other, false);
  b.owner.claim();
  assert.equal(a.owner.owns(), false);
  assert.equal(b.owner.owns(), true);
});
