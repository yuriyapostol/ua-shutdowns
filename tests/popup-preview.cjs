// Isolated browser preview. Storage, navigation and clipboard stay in memory.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { fixtureState } = require('./storage-fixture.cjs');
const { i18nFixtureSource } = require('./i18n-fixture.cjs');
const root = resolve(__dirname, '..');
const read = file => readFileSync(resolve(root, file), 'utf8');

function installFixture(data, version) {
  window.previewData = data;
  window.navigationCalls = [];
  window.copiedSchedules = [];
  window.previewErrors = [];
  window.addEventListener('error', event => previewErrors.push(event.message));
  window.addEventListener('unhandledrejection', event => previewErrors.push(String(event.reason)));
  const listeners = new Set();
  const storage = (values, area) => ({
    async get(keys) {
      if (keys == null) return structuredClone(values);
      return Object.fromEntries((typeof keys === 'string' ? [keys] : keys).filter(key => key in values)
        .map(key => [key, structuredClone(values[key])]));
    },
    async set(changes) {
      if (window.failWrites) throw Error('Storage unavailable');
      const event = Object.fromEntries(Object.entries(changes).map(([key, value]) =>
        [key, { oldValue: structuredClone(values[key]), newValue: structuredClone(value) }]));
      Object.assign(values, structuredClone(changes));
      for (const listener of listeners) listener(event, area);
    },
    async remove(keys) {
      for (const key of typeof keys === 'string' ? [keys] : keys) delete values[key];
    }
  });
  window.chrome = {
    storage: { local: storage(data, 'local'), session: storage({}, 'session'),
      onChanged: { addListener(listener) { listeners.add(listener); } } },
    runtime: { getManifest: () => ({ version }), getURL: path => new URL(path, document.baseURI).href,
      onMessage: { addListener() {} },
      async sendMessage(message) { navigationCalls.push(message); return { ok: true }; } },
    tabs: { query: async () => [], onActivated: { addListener() {} }, onUpdated: { addListener() {} } }
  };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    async writeText(text) { copiedSchedules.push(text); }
  } });
  window.close = () => {};
}

// File previews use data URLs for the lazily loaded QR module, because Chrome
// restricts imports between file URLs. Production keeps the normal local import.
function moduleUrl(file) {
  const source = read(file).replace(/((?:from\s*|import\s*)["'])(\.[^"']+)(["'])/g,
    (_, before, reference, after) => before + moduleUrl(resolve(root, file, '..', reference)) + after);
  return 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
}

function inlineCss(source, from = root) {
  source = source.replace(/@import url\(["']([^"']+)["']\);/g, (_, reference) => {
    const file = resolve(from, reference);
    return inlineCss(readFileSync(file, 'utf8'), resolve(file, '..'));
  });
  return source.replace(/url\(["']([^"']+)["']\)/g, (_, reference) => {
    if (reference.startsWith('data:')) return 'url("' + reference + '")';
    const file = resolve(from, reference);
    const mime = file.endsWith('.svg') ? 'image/svg+xml' : 'font/ttf';
    return 'url("data:' + mime + ';base64,' + readFileSync(file).toString('base64') + '#' + file.split('/').at(-1) + '")';
  });
}

function previewHtml({ history = false, interfaceLanguage = 'uk', uiLocale = 'uk', preferredLanguages = [uiLocale], observedAt } = {}) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date());
  const shift = days => new Date(Date.parse(today + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  const day = { date: today, lines: [[[60, 120], [240, 360]]] };
  const data = { interfaceLanguage, autoClosePopups: true, scheduleData: fixtureState([
    { id: 'fixture-1', region: 'krem', city: 'Обухів', street: 'Миру', house: '12 А', queue: '4.1', ...(history ? { schedules: {
      [today]: day,
      [shift(-1)]: { date: shift(-1), queue: '4.2', lines: [[[60, 120]]] },
      [shift(1)]: { date: shift(1), lines: [[]] }
    } } : { schedule: day }) },
    { id: 'fixture-2', region: 'krem', city: 'Обухів', street: 'Київська', house: '7', queue: '4.1', schedule: day },
    { id: 'fixture-3', region: 'oem', city: 'Одеса', street: 'Миру', house: '25' }
  ]) };
  if (observedAt !== undefined) {
    for (const archive of Object.values(data.scheduleData.archives)) {
      for (const versions of Object.values(archive.days)) {
        for (const version of versions) version.observedAt = observedAt;
      }
    }
  }
  const inline = source => '<script>' + source.replace(/<\/script/gi, '<\\/script') + '</script>';
  let html = read('popup.html').replace('<head>', '<head>\n<base href="' + pathToFileURL(root + '/').href + '">');
  html = html.replace('  <script src="i18n-catalogs.js" defer></script>',
    () => inline('(' + installFixture.toString() + ')(' + JSON.stringify(data) + ',' + JSON.stringify(JSON.parse(read('manifest.json')).version) + ');\n' + i18nFixtureSource(uiLocale, {}, preferredLanguages)));
  html = html.replace('  <script src="i18n.js" defer></script>', '');
  html = html.replace('  <script src="ui/sharing.js" defer></script>', () => inline(read('ui/sharing.js')
    .replace("import('../schedule-sharing.mjs')", 'import(' + JSON.stringify(moduleUrl('schedule-sharing.mjs')) + ')')));
  html = html.replace('<link rel="stylesheet" href="popup.css">', () => '<style>' + inlineCss(read('popup.css')) + '</style>');
  return html;
}
module.exports = { previewHtml };
