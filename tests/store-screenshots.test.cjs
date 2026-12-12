const { test } = require('node:test');
const assert = require('node:assert/strict');
const script = import('../scripts/store-screenshots.mjs');

test('screenshot CLI validates dates, local endpoint and locale paths', async () => {
  const { options } = await script;
  assert.deepEqual(options(['--languages', 'uk,en,uk']).languages, ['uk', 'en']);
  assert.equal(options(['--date', '2024-02-29']).date, '2024-02-29');
  assert.equal(options([]).tabStripHeight, 40);
  const listingLanguages = require('node:fs').readdirSync(require('node:path').resolve(__dirname, '../store'), { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  assert.deepEqual(options([]).languages, listingLanguages);
  assert.throws(() => options(['--languages', 'crh']), /Chrome Web Store does not support/);
  assert.deepEqual(options(['--languages', 'crh,pt_PT,no', '--output', '/tmp/ua-localized-previews']).languages, ['crh', 'pt_PT', 'no']);
  assert.deepEqual(options(['--languages', 'cs,ro,sk,nl']).languages, ['cs', 'ro', 'sk', 'nl']);
  assert.throws(() => options(['--tab-strip-height', '-1']));
  for (const args of [
    ['--languages', '../uk'], ['--languages', ''], ['--date', '2026-02-29'],
    ['--date', 'tomorrow'], ['--timeout', '0'], ['--delay', '-1'],
    ['--browser-url', 'https://127.0.0.1:9222'], ['--browser-url', 'http://example.com:9222'],
    ['--extension-id', 'wrong']
  ]) assert.throws(() => options(args), args.join(' '));
});

test('desktop backend selects GNOME on Wayland and respects explicit X11 selection', async () => {
  const { captureBackend, options } = await script;
  assert.equal(captureBackend(options([]), { XDG_SESSION_TYPE: 'wayland' }), 'gnome');
  assert.equal(captureBackend(options([]), { WAYLAND_DISPLAY: 'wayland-0' }), 'gnome');
  assert.equal(captureBackend(options([]), { XDG_SESSION_TYPE: 'x11' }), 'x11');
  assert.equal(captureBackend(options(['--capture-backend', 'x11']), { WAYLAND_DISPLAY: 'wayland-0' }), 'x11');
  assert.throws(() => options(['--capture-backend', 'unknown']));
});

test('GNOME capture discards incompatible Snap schemas but preserves desktop session access', async () => {
  const { screenshotEnvironment } = await script;
  const environment = { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus',
    GSETTINGS_SCHEMA_DIR: '/home/user/snap/code/schemas', XDG_DATA_DIRS: '/snap/code/usr/share:/usr/share',
    GIO_MODULE_DIR: '/home/user/snap/code/modules', GTK_MODULES: 'gail:atk-bridge' };
  const result = screenshotEnvironment(environment);
  assert.equal(result.GSETTINGS_SCHEMA_DIR, undefined);
  assert.equal(result.GIO_MODULE_DIR, undefined);
  assert.equal(result.GTK_MODULES, undefined);
  assert.equal(result.XDG_DATA_DIRS, '/usr/local/share:/usr/share');
  assert.equal(result.DISPLAY, environment.DISPLAY);
  assert.equal(result.DBUS_SESSION_BUS_ADDRESS, environment.DBUS_SESSION_BUS_ADDRESS);
  assert.equal(environment.GSETTINGS_SCHEMA_DIR, '/home/user/snap/code/schemas');
  assert.deepEqual(screenshotEnvironment({ DISPLAY: ':0', XDG_DATA_DIRS: '/custom/share:/usr/share' }), { DISPLAY: ':0', XDG_DATA_DIRS: '/custom/share:/usr/share' });
});

test('Wayland captures the composited desktop and crops it without calling X11 import', async () => {
  const { captureDesktop } = await script;
  const calls = [];
  await captureDesktop('/tmp/ua-shutdowns-capture-unit-test.png', { left: 40, top: 8 }, 'gnome', async (command, args) => {
    calls.push({ command, args });
  });
  assert.deepEqual(calls, [
    { command: 'gnome-screenshot', args: ['--file', '/tmp/ua-shutdowns-capture-unit-test.png.desktop.png'] },
    { command: 'convert', args: ['/tmp/ua-shutdowns-capture-unit-test.png.desktop.png', '-crop', '1280x800+40+8', '+repage', '/tmp/ua-shutdowns-capture-unit-test.png'] }
  ]);
});

test('Chrome GTK shadow is excluded when sizing and cropping the visible window', async () => {
  const { nativeWindowId, frameInsets, visibleBounds } = await script;
  const bounds = { left: 40, top: 8, width: 1280, height: 800 };
  const tree = '     0x1e00004 "DTEK - Google Chrome": ("google-chrome" "Google-chrome")  1280x800+40+8  +40+8\n';
  assert.equal(nativeWindowId(tree, bounds), '0x1e00004');
  const frame = frameInsets('_GTK_FRAME_EXTENTS(CARDINAL) = 22, 22, 19, 25\n');
  assert.deepEqual(frame, { left: 22, right: 22, top: 19, bottom: 25 });
  assert.throws(() => visibleBounds(bounds, frame), /1236×756/);
  assert.deepEqual(visibleBounds({ ...bounds, width: 1324, height: 844 }, frame), { left: 62, top: 27, width: 1280, height: 800 });
  assert.deepEqual(visibleBounds({ ...bounds, width: 1324, height: 884 }, frame, 40), { left: 62, top: 67, width: 1280, height: 800 });
  assert.deepEqual(visibleBounds(bounds, frameInsets('_GTK_FRAME_EXTENTS: not found.')), bounds);
  assert.throws(() => nativeWindowId(tree + tree, bounds), /Cannot identify/);
});

test('PNG validation reads real store image dimensions and rejects other data', async () => {
  const { pngSize } = await script;
  const { readFile } = require('node:fs/promises');
  assert.deepEqual(pngSize(await readFile(new URL('../store/uk/screenshots/01-schedule.png', `file://${__filename}`))), { width: 1280, height: 800 });
  assert.throws(() => pngSize(Buffer.from('not a PNG')));
});

test('black captures from a locked desktop are rejected before replacing store screenshots', async () => {
  const { verifyCaptureContent } = await script;
  for (const stdout of ['0', '0.0001', '', 'invalid', '2']) {
    await assert.rejects(verifyCaptureContent('/tmp/capture.png', async () => ({ stdout })), /Unlock the desktop/);
  }
  await verifyCaptureContent('/tmp/capture.png', async (command, args) => {
    assert.equal(command, 'convert');
    assert.deepEqual(args, ['/tmp/capture.png', '-format', '%[fx:mean]', 'info:']);
    return { stdout: '0.92' };
  });
});

class FakeSocket extends EventTarget {
  sent = [];
  send(data) { this.sent.push(JSON.parse(data)); }
  reply(data) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) })); }
  close() { this.dispatchEvent(new Event('close')); }
}

test('CDP routes concurrent session replies and propagates protocol errors', async () => {
  const { CDP } = await script;
  const socket = new FakeSocket();
  const cdp = new CDP(socket);
  const first = cdp.call('Runtime.evaluate', { expression: '1' }, 'popup');
  const second = cdp.call('Browser.getWindowBounds', { windowId: 7 });
  assert.equal(socket.sent[0].sessionId, 'popup');
  socket.reply({ id: socket.sent[1].id, result: { bounds: { width: 1280 } } });
  socket.reply({ id: socket.sent[0].id, error: { message: 'Popup closed' } });
  assert.deepEqual(await second, { bounds: { width: 1280 } });
  await assert.rejects(first, /Runtime.evaluate: Popup closed/);
  assert.equal(cdp.pending.size, 0);
  cdp.close();
});

test('CDP surfaces JavaScript failures and rejects pending operations on disconnect', async () => {
  const { CDP } = await script;
  const socket = new FakeSocket();
  const cdp = new CDP(socket);
  const evaluation = cdp.evaluate('popup', 'missing()');
  socket.reply({ id: socket.sent[0].id, result: { exceptionDetails: { exception: { description: 'ReferenceError: missing' } } } });
  await assert.rejects(evaluation, /ReferenceError: missing/);
  const pending = cdp.call('Target.getTargets');
  cdp.close();
  await assert.rejects(pending, /connection closed/);
  assert.equal(cdp.pending.size, 0);
});

test('discovery includes installed copies without running worker targets and reports disabled copies', async () => {
  const { discoverExtensions } = await script;
  const calls = [];
  const cdp = {
    async call(method, params) {
      calls.push({ method, params });
      if (method === 'Target.createTarget') return { targetId: 'manager' };
      if (method === 'Target.closeTarget') return { success: true };
      throw new Error(`Unexpected call: ${method}`);
    },
    async attach(id) { assert.equal(id, 'manager'); return 'inventory-session'; },
    async evaluate(session, expression) {
      assert.equal(session, 'inventory-session');
      if (expression.startsWith('typeof')) return true;
      return [
        { id: 'a'.repeat(32), name: 'UA Shutdowns — графіки відключень', state: 'ENABLED' },
        { id: 'b'.repeat(32), name: 'Other extension', state: 'ENABLED' },
        { id: 'c'.repeat(32), name: 'UA Shutdowns — old copy', state: 'DISABLED' }
      ];
    }
  };
  assert.deepEqual((await discoverExtensions(cdp, { timeout: 1000 })).map(x => x.state), ['ENABLED', 'DISABLED']);
  assert.deepEqual(calls.at(-1), { method: 'Target.closeTarget', params: { targetId: 'manager' } });
});

test('explicit extension ID bypasses worker discovery and Chrome inventory', async () => {
  const { discoverExtensions } = await script;
  const id = 'a'.repeat(32);
  assert.deepEqual(await discoverExtensions({}, { 'extension-id': id }), [{ id, state: 'ENABLED' }]);
});

test('inventory failures close their tab and explain how to select the connected profile', async () => {
  const { discoverExtensions } = await script;
  let closed = false;
  const cdp = {
    async call(method) {
      if (method === 'Target.createTarget') return { targetId: 'manager' };
      if (method === 'Target.closeTarget') { closed = true; return {}; }
      throw new Error(method);
    },
    async attach() { return 'session'; },
    async evaluate() { throw new Error('Inventory unavailable'); }
  };
  await assert.rejects(discoverExtensions(cdp, { timeout: 1000, 'browser-url': 'http://127.0.0.1:9222' }), /--extension-id.*127\.0\.0\.1:9222/);
  assert.equal(closed, true);
});

test('--list reads saved addresses without any running worker and closes its temporary tabs', async () => {
  const { CDP, main, options } = await script;
  const originalConnect = CDP.connect;
  const originalLog = console.log;
  const output = [];
  const closed = [];
  const id = 'a'.repeat(32);
  const address = { id: 'saved-address', region: 'kem', city: 'Київ', street: 'Хрещатик', house: '4' };
  let disconnected = false;
  CDP.connect = async () => ({
    async call(method, params) {
      if (method === 'Target.createTarget') {
        if (params.url.startsWith('chrome-extension:')) assert.equal(params.hidden, true);
        return { targetId: params.url.startsWith('chrome:') ? 'manager' : 'controller' };
      }
      if (method === 'Target.closeTarget') { closed.push(params.targetId); return {}; }
      throw new Error(`Unexpected call: ${method}`);
    },
    async attach(target) { return target; },
    async evaluate(session, expression) {
      if (expression.startsWith('typeof')) return true;
      if (session === 'manager') return [{ id, name: 'UA Shutdowns — DTEK', state: 'ENABLED' }];
      if (session === 'controller' && expression === 'AddressSettings.list()') return [address];
      throw new Error(`Unexpected evaluation: ${expression}`);
    },
    close() { disconnected = true; }
  });
  console.log = message => output.push(message);
  try {
    await main(options(['--list']));
    assert.deepEqual(JSON.parse(output[0]), [{ extensionId: id, state: 'ENABLED', addresses: [address] }]);
    assert.deepEqual(closed, ['manager', 'controller']);
    assert.equal(disconnected, true);
  } finally { CDP.connect = originalConnect; console.log = originalLog; }
});

test('capture attaches to a blank tab and navigates to DTEK without a fragment', async () => {
  const { openCapturePage } = await script;
  const vm = require('node:vm');
  let tabUrl, selected, navigation;
  const context = vm.createContext({
    chrome: {
      tabs: {
        async create({ url }) { tabUrl = url; return { id: 42, windowId: 9 }; },
        async remove() { throw new Error('Unexpected tab removal'); }
      },
      storage: { session: { async set(value) { selected = value; } } },
      windows: { async update(id) { assert.equal(id, 9); } }
    },
    AddressNavigation: { key: id => `address-for-tab:${id}` },
    DtekSites: { get: () => ({ url: 'https://www.dtek-krem.com.ua/ua/shutdowns' }) }
  });
  const cdp = {
    async evaluate(session, expression) { assert.equal(session, 'controller'); return vm.runInContext(expression, context); },
    async targets() { return [{ targetId: 'capture', url: tabUrl }]; },
    async attach(target) { assert.equal(target, 'capture'); return 'page'; },
    async call(method, params, session) {
      assert.equal(method, 'Page.navigate');
      assert.equal(session, 'page');
      assert.equal(selected['address-for-tab:42'].id, 'saved');
      navigation = params.url;
      return {};
    }
  };
  const result = await openCapturePage(cdp, 'controller', { id: 'saved', region: 'krem' });
  assert.equal(result.tab.id, 42);
  assert.equal(navigation, 'https://www.dtek-krem.com.ua/ua/shutdowns');
  assert.equal(new URL(navigation).hash, '');
});

test('DTEK readiness uses address normalization for 17 А / 17A and checks street and city', async () => {
  const { waitForDtekPage } = await script;
  const vm = require('node:vm');
  const { readFileSync } = require('node:fs');
  const context = vm.createContext({});
  vm.runInContext(readFileSync(require.resolve('../address-identity.js'), 'utf8'), context);
  const address = { region: 'krem', city: 'Обухів', street: 'Миру', house: '17 А' };
  let comparisons = 0;
  let house = '17A';
  const cdp = {
    async evaluate(session, expression) {
      if (session === 'page') return { fields: { region: 'krem', city: 'м. Обухів', street: 'вул. Миру', house }, table: true, message: true };
      comparisons++;
      return vm.runInContext(expression, context);
    }
  };
  await waitForDtekPage(cdp, 'page', 'controller', address, 1000);
  assert.equal(comparisons, 1);
  house = '17/1';
  await assert.rejects(waitForDtekPage(cdp, 'page', 'controller', address, 1), /Last DTEK state:.*17\/1/);
});
