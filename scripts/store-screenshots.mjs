#!/usr/bin/env node
// Capture the real Chrome window, including browser chrome and the action popup.
import { execFile as execFileCallback } from 'node:child_process';
import { promisify, parseArgs } from 'node:util';
import { access, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { readdirSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import chromeLocales from './chrome-locales.cjs';

const execFile = promisify(execFileCallback);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { isChromeStoreLocale } = chromeLocales;
const supportedLanguages = readdirSync(join(root, '_locales'), { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
const storeLanguages = supportedLanguages.filter(locale => isChromeStoreLocale(locale) && existsSync(join(root, 'store', locale, 'description.txt')));
export const screens = ['01-schedule', '02-share', '03-date', '04-settings', '05-archive'];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const literal = JSON.stringify;

export function options(args) {
  const { values } = parseArgs({ args, options: {
    'browser-url': { type: 'string', default: 'http://127.0.0.1:9222' },
    'extension-id': { type: 'string' }, 'address-id': { type: 'string' },
    languages: { type: 'string', default: storeLanguages.join(',') },
    output: { type: 'string', default: join(root, 'store') },
    date: { type: 'string' }, 'message-selector': { type: 'string', default: '#showCurOutage' },
    timeout: { type: 'string', default: '90' }, delay: { type: 'string', default: '500' },
    'capture-backend': { type: 'string', default: 'auto' },
    'tab-strip-height': { type: 'string', default: '40' },
    overwrite: { type: 'boolean' }, list: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }
  } });
  const url = new URL(values['browser-url']);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('--browser-url must be a local HTTP debugging endpoint.');
  }
  if (values['extension-id'] && !/^[a-p]{32}$/.test(values['extension-id'])) throw new Error('Invalid extension ID.');
  if (!['auto', 'x11', 'gnome'].includes(values['capture-backend'])) throw new Error('--capture-backend must be auto, x11 or gnome.');
  const languages = [...new Set(values.languages.split(',').map(x => x.trim()))];
  if (languages.some(x => !supportedLanguages.includes(x))) throw new Error('Unsupported language.');
  if (resolve(values.output) === join(root, 'store') && languages.some(locale => !isChromeStoreLocale(locale))) {
    throw new Error('Chrome Web Store does not support this language. Use --output with a separate preview directory for interface-only translations.');
  }
  if (values.date && (!/^\d{4}-\d{2}-\d{2}$/.test(values.date) ||
      !Number.isFinite(Date.parse(values.date)) || new Date(values.date).toISOString().slice(0, 10) !== values.date)) {
    throw new Error('--date must be a valid YYYY-MM-DD date.');
  }
  const timeout = Number(values.timeout) * 1000;
  const delay = Number(values.delay);
  const tabStripHeight = Number(values['tab-strip-height']);
  if (!Number.isInteger(tabStripHeight) || tabStripHeight < 0 || tabStripHeight > 200) throw new Error('--tab-strip-height must be an integer from 0 to 200.');
  if (!Number.isFinite(timeout) || timeout <= 0 || !Number.isFinite(delay) || delay < 0) throw new Error('Invalid timeout/delay.');
  return { ...values, languages, timeout, delay, tabStripHeight, output: resolve(values.output) };
}

export class CDP {
  constructor(socket) {
    this.socket = socket;
    this.pending = new Map();
    this.id = 0;
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      const request = this.pending.get(message.id);
      if (!request) return;
      this.pending.delete(message.id);
      clearTimeout(request.timer);
      if (message.error) request.reject(new Error(`${request.method}: ${message.error.message}`));
      else request.resolve(message.result);
    });
    socket.addEventListener('close', () => {
      for (const request of this.pending.values()) {
        clearTimeout(request.timer);
        request.reject(new Error('Chrome debugging connection closed.'));
      }
      this.pending.clear();
    });
  }
  static async connect(url) {
    let version;
    try { version = await (await fetch(new URL('/json/version', url), { signal: AbortSignal.timeout(5000) })).json(); }
    catch (error) { throw new Error(`Cannot connect to Chrome at ${url}. See store/SCREENSHOTS.uk.md.`, { cause: error }); }
    const socket = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { socket.close(); reject(new Error('WebSocket connection timed out.')); }, 5000);
      socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Cannot open Chrome debugging WebSocket.')); }, { once: true });
    });
    return new CDP(socket);
  }
  call(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out.`));
      }, 15000);
      this.pending.set(id, { resolve, reject, timer, method });
      try { this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); }
      catch (error) { clearTimeout(timer); this.pending.delete(id); reject(error); }
    });
  }
  async attach(targetId) {
    return (await this.call('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  }
  async evaluate(sessionId, expression) {
    const result = await this.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async targets() { return (await this.call('Target.getTargets')).targetInfos; }
  close() { this.socket.close(); }
}

async function waitFor(read, description, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const result = await read();
      if (result) return result;
    } catch (error) {
      if (!/Execution context was destroyed|Cannot find context/.test(error.message)) throw error;
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

// Only remove paragraphs from the selected informational block, never the form or schedule.
export function shortenMessage(selector) {
  const blocks = [...document.querySelectorAll(selector)].filter(e => e.getClientRects().length);
  if (!blocks.length) throw new Error('DTEK message block not found; check --message-selector.');
  let removed = 0;
  for (const block of blocks) {
    const paragraphs = block.matches('p') ? [block] : [...block.querySelectorAll('p')];
    const first = paragraphs.find(p => p.textContent.trim());
    if (!first) throw new Error('DTEK message has no paragraphs; check --message-selector.');
    for (const p of paragraphs) if (p !== first) { p.remove(); removed++; }
    // DTEK also appends extra paragraphs as <br> inside a single <p>.
    const br = first.querySelector('br');
    if (br) {
      const range = document.createRange();
      range.setStartBefore(br);
      range.setEnd(first, first.childNodes.length);
      range.deleteContents();
      removed++;
    }
  }
  return removed;
}

export function pngSize(buffer) {
  if (buffer.length < 24 || buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Capture is not PNG.');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

export async function verifyCaptureContent(file, run = execFile) {
  const { stdout } = await run('convert', [file, '-format', '%[fx:mean]', 'info:'], { timeout: 15000 });
  const mean = Number.parseFloat(stdout);
  if (!Number.isFinite(mean) || mean <= 0.001 || mean > 1) {
    throw new Error('Screenshot is black or unreadable. Unlock the desktop and keep Chrome visible before retrying; the existing screenshot was not replaced.');
  }
}

export function captureBackend(config, environment = process.env) {
  if (config['capture-backend'] !== 'auto') return config['capture-backend'];
  return environment.XDG_SESSION_TYPE === 'wayland' || environment.WAYLAND_DISPLAY ? 'gnome' : 'x11';
}

export function screenshotEnvironment(environment = process.env) {
  const clean = { ...environment };
  // VS Code Snap exports its own old GLib schemas and modules. Use the host
  // desktop's libraries for the host gnome-screenshot executable.
  if (['GSETTINGS_SCHEMA_DIR', 'XDG_DATA_DIRS', 'GIO_MODULE_DIR'].some(key => clean[key]?.includes('/snap/'))) {
    clean.XDG_DATA_DIRS = '/usr/local/share:/usr/share';
    for (const key of ['GSETTINGS_SCHEMA_DIR', 'GIO_MODULE_DIR', 'GIO_EXTRA_MODULES', 'GTK_MODULES', 'GTK_PATH', 'GTK_EXE_PREFIX']) delete clean[key];
  }
  return clean;
}

export async function captureDesktop(file, bounds, backend, run = execFile) {
  const crop = `1280x800+${bounds.left}+${bounds.top}`;
  if (backend === 'x11') {
    await run('import', ['-window', 'root', '-crop', crop, '+repage', file], { timeout: 15000 });
    return;
  }
  const desktop = file + '.desktop.png';
  try {
    // GNOME captures composited Wayland output, including toolbar and native
    // popup. Xwayland's root drawable does not contain that desktop image.
    await run('gnome-screenshot', ['--file', desktop], { timeout: 20000, env: screenshotEnvironment() });
    await run('convert', [desktop, '-crop', crop, '+repage', file], { timeout: 15000 });
  } finally { await rm(desktop, { force: true }); }
}

export function nativeWindowId(tree, bounds) {
  const matches = tree.split('\n').map(line => line.match(/^\s+(0x[\da-f]+).*?\s(\d+)x(\d+)[+-]\d+[+-]\d+\s+([+-]\d+)([+-]\d+)\s*$/i))
    .filter(match => match && +match[2] === bounds.width && +match[3] === bounds.height && +match[4] === bounds.left && +match[5] === bounds.top);
  if (matches.length !== 1) throw new Error('Cannot identify the native Chrome window for capture. Keep only one window at the capture position.');
  return matches[0][1];
}

export function frameInsets(properties) {
  const match = properties.match(/_GTK_FRAME_EXTENTS\(CARDINAL\)\s*=\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)/);
  return match ? { left: +match[1], right: +match[2], top: +match[3], bottom: +match[4] } : { left: 0, right: 0, top: 0, bottom: 0 };
}

export function visibleBounds(bounds, frame, tabStripHeight = 0) {
  const width = bounds.width - frame.left - frame.right;
  const height = bounds.height - frame.top - frame.bottom - tabStripHeight;
  if (width !== 1280 || height !== 800) throw new Error(`Chrome visible area is ${width}×${height}, expected 1280×800.`);
  return { left: bounds.left + frame.left, top: bounds.top + frame.top + tabStripHeight, width, height };
}

async function fillToolbarCorners(file) {
  // Cropping away the tab strip exposes the toolbar's rounded top corners.
  // Fill only those small patches with the actual toolbar background color.
  const { stdout } = await execFile('convert', [file, '-format', '%[pixel:p{20,12}]', 'info:']);
  await execFile('convert', [file, '-fill', stdout.trim(), '-draw',
    'rectangle 0,0 11,11 rectangle 1268,0 1279,11', file], { timeout: 15000 });
}

export async function discoverExtensions(cdp, config) {
  if (config['extension-id']) return [{ id: config['extension-id'], state: 'ENABLED' }];
  // Target.getTargets only lists running contexts, not installed extensions.
  // Read Chrome's own inventory so a suspended MV3 worker is also discoverable.
  const { targetId } = await cdp.call('Target.createTarget', { url: 'chrome://extensions/', background: true });
  try {
    const session = await cdp.attach(targetId);
    await waitFor(() => cdp.evaluate(session, "typeof chrome.developerPrivate?.getExtensionsInfo === 'function'"),
      'Chrome extension inventory (or supply --extension-id from chrome://extensions)', Math.min(config.timeout, 5000));
    const installed = await cdp.evaluate(session, `new Promise((resolve, reject) => {
      chrome.developerPrivate.getExtensionsInfo({includeDisabled:true, includeTerminated:true}, items => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(items.map(({id,name,state}) => ({id,name,state})));
      });
    })`);
    return installed.filter(item => /^UA Shutdowns\b/i.test(item.name));
  } catch (error) {
    throw new Error(`Cannot read installed extensions: ${error.message} Use --extension-id ID from chrome://extensions in the browser connected at ${config['browser-url']}.`);
  } finally { await cdp.call('Target.closeTarget', { targetId }); }
}

export async function openCapturePage(cdp, controller, address) {
  // Identify the blank tab before navigating, so DTEK never receives a marker URL.
  const marker = `about:blank#store-tab-${process.pid}-${Date.now()}`;
  const tab = await cdp.evaluate(controller, `(async () => {
    const tab = await chrome.tabs.create({url:${literal(marker)}, active:true});
    await chrome.storage.session.set({[AddressNavigation.key(tab.id)]: {
      id:${literal(address.id)}, region:${literal(address.region)}, pending:true
    }});
    return {id:tab.id, windowId:tab.windowId};
  })()`);
  try {
    const target = await waitFor(async () => (await cdp.targets()).find(t => t.url === marker), 'new capture tab', 5000);
    const page = await cdp.attach(target.targetId);
    const url = await cdp.evaluate(controller, `DtekSites.get(${literal(address.region)}).url`);
    await cdp.evaluate(controller, `chrome.windows.update(${tab.windowId}, {state:'normal', focused:true})`);
    const navigation = await cdp.call('Page.navigate', { url }, page);
    if (navigation.errorText) throw new Error(`DTEK navigation failed: ${navigation.errorText}`);
    return { tab, target, page };
  } catch (error) {
    await cdp.evaluate(controller, `chrome.tabs.remove(${tab.id})`).catch(() => {});
    throw error;
  }
}

export async function waitForDtekPage(cdp, page, controller, address, timeout, progress = () => {}) {
  let snapshot;
  let nextReport = Date.now() + 5000;
  try {
    await waitFor(async () => {
      snapshot = await cdp.evaluate(page, `(() => {
        const value = id => document.getElementById(id)?.value.trim() || '';
        return {url:location.href, title:document.title, error:document.querySelector('.error-code')?.textContent || '', fields:{region:${literal(address.region)},
          city:value('city') || ${literal(address.region === 'kem' ? 'Київ' : '')},
          street:value('street'), house:value('house_num')},
          table:!!document.querySelector('#discon-fact table'),
          message:!!document.querySelector('#showCurOutage p')?.textContent.trim()};
      })()`);
      if (snapshot.error) throw new Error(`DTEK browser error: ${snapshot.error}`);
      // Reuse the extension's address comparison: e.g. "17 А" and "17А" match.
      const matches = await cdp.evaluate(controller, `AddressIdentity.matchesPage(${literal(address)}, ${literal(snapshot.fields)})`);
      if (Date.now() >= nextReport) {
        progress(`Очікування ДТЕК: поля ${literal(snapshot.fields)}, графік: ${snapshot.table ? 'є' : 'немає'}, повідомлення: ${snapshot.message ? 'є' : 'немає'}.`);
        nextReport = Date.now() + 5000;
      }
      return matches && snapshot.table && snapshot.message;
    }, 'saved address and DTEK schedule', timeout);
  } catch (error) {
    throw new Error(`${error.message} Last DTEK state: ${literal(snapshot)}. Check site availability, address selection and any blocking dialogs.`);
  }
}

export async function main(config) {
  const progress = message => { if (!config.list) console.error(message); };
  const backend = captureBackend(config);
  if (config.help) {
    console.log(`Usage: npm run store:screenshots -- [options]
  --list                       List installed UA Shutdowns copies and saved addresses
  --extension-id ID             Select UA Shutdowns if more than one copy is installed
  --address-id ID               Address to open on DTEK (default: first saved address)
  --languages uk,en             Default: ${storeLanguages.join(',')}
  --date YYYY-MM-DD             Schedule date (default: today)
  --output PATH                Default: store/<language>/screenshots/*.png
  --overwrite                  Replace existing screenshots
  --browser-url URL            Default: http://127.0.0.1:9222
  --message-selector CSS       Default: #showCurOutage (yellow DTEK message)
  --capture-backend auto|x11|gnome  Default: auto (GNOME on Wayland, X11 otherwise)
  --tab-strip-height PIXELS     Crop above address bar; default: 40 (0 keeps tabs)
  --timeout SECONDS            Page/UI timeout; default: 90
  --delay MILLISECONDS         Settle delay before capture; default: 500
Requires Node 22+, Chrome 127+, ImageMagick, and X11 or GNOME Wayland.
GNOME Wayland also requires gnome-screenshot; start Chrome with --ozone-platform=x11.
Setup and examples: store/SCREENSHOTS.uk.md`);
    return;
  }
  if (!config.list) {
    progress(`Перевірка захоплення екрана (${backend}) та папки скриншотів…`);
    if (!process.env.DISPLAY) throw new Error('DISPLAY is required. Run in the same desktop session as Chrome, with Chrome started using --ozone-platform=x11.');
    if (backend === 'gnome') {
      try {
        await execFile('gnome-screenshot', ['--version'], { env: screenshotEnvironment(), timeout: 5000 });
        await execFile('convert', ['-version']);
      } catch (error) {
        throw new Error(`GNOME Wayland capture requires gnome-screenshot and ImageMagick (Ubuntu: sudo apt install gnome-screenshot imagemagick). ${error.message}`);
      }
    } else await execFile('import', ['-version']);
    await execFile('convert', ['-version']);
    await execFile('xdpyinfo', []); // Fail before touching Chrome if X11 is inaccessible.
    await execFile('xprop', ['-root', '_NET_SUPPORTING_WM_CHECK'], { timeout: 5000 }).catch(error => {
      if (error.code === 'ENOENT') throw new Error('xprop is required (Ubuntu: sudo apt install x11-utils).');
      throw error;
    });
    for (const language of config.languages) for (const screen of screens) {
      const file = join(config.output, language, 'screenshots', `${screen}.png`);
      const exists = await access(file).then(() => true, () => false);
      if (exists && !config.overwrite) throw new Error(`${file} already exists. Use --overwrite or --output.`);
    }
  }
  progress(`Підключення до Chrome: ${config['browser-url']}…`);
  const cdp = await CDP.connect(config['browser-url']);
  let worker, originalLanguage, changedLanguage = false, tabId, popup;
  const controllers = [];
  const evaluate = (session, expression) => cdp.evaluate(session, expression);
  const closePopup = async () => {
    if (!popup) return;
    const session = popup;
    popup = null;
    // Closing the popup destroys its execution context; do not await that context.
    await cdp.call('Runtime.evaluate', { expression: 'setTimeout(() => window.close(), 0)' }, session).catch(() => {});
    await sleep(200);
  };
  try {
    progress('Пошук розширення та читання адрес…');
    const candidates = await discoverExtensions(cdp, config);
    if (!candidates.length) throw new Error(`UA Shutdowns is not installed in the browser profile connected at ${config['browser-url']}. Check chrome://extensions in that browser, or pass --extension-id ID explicitly.`);
    const found = [];
    for (const candidate of candidates) {
      if (candidate.state !== 'ENABLED') {
        if (config.list) { found.push({ extensionId: candidate.id, state: candidate.state, addresses: [] }); continue; }
        throw new Error(`UA Shutdowns (${candidate.id}) is ${candidate.state}. Enable it in chrome://extensions.`);
      }
      // Hidden CDP targets keep the extension context alive without a visible tab.
      const { targetId } = await cdp.call('Target.createTarget', {
        url: `chrome-extension://${candidate.id}/popup.html#store-controller`, background: true, hidden: true
      });
      controllers.push(targetId);
      const session = await cdp.attach(targetId);
      await waitFor(() => evaluate(session, "typeof AddressSettings !== 'undefined' && typeof DtekSites !== 'undefined'"),
        `UA Shutdowns extension page (${candidate.id}); check the ID and enabled state`, Math.min(config.timeout, 5000));
      found.push({ extensionId: candidate.id, session, state: candidate.state, addresses: await evaluate(session, 'AddressSettings.list()') });
    }
    if (config.list) {
      console.log(JSON.stringify(found.map(({ extensionId, state, addresses }) => ({ extensionId, state,
        addresses: addresses.map(({ id, region, city, street, house }) => ({ id, region, city, street, house })) })), null, 2));
      return;
    }
    if (found.length !== 1) throw new Error(`Found ${found.length} UA Shutdowns copies. Use --list and --extension-id to select one.`);
    worker = found[0].session;
    const extensionId = found[0].extensionId;
    const address = config['address-id'] ? found[0].addresses.find(a => a.id === config['address-id']) : found[0].addresses[0];
    if (!address?.region) throw new Error('Saved address with a DTEK region required. Use --list / --address-id.');
    originalLanguage = await evaluate(worker, "chrome.storage.local.get('interfaceLanguage')");
    progress('Відкриття ДТЕК зі збереженою адресою…');
    const { tab, target: exactTarget, page } = await openCapturePage(cdp, worker, address);
    tabId = tab.id;
    progress('Встановлення розміру вікна 1280×800…');
    const { windowId } = await cdp.call('Browser.getWindowForTarget', { targetId: exactTarget.targetId });
    await cdp.call('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    await cdp.call('Browser.setWindowBounds', { windowId, bounds: { left: 0, top: 0, width: 1280, height: 800 } });
    await waitFor(async () => {
      const { bounds } = await cdp.call('Browser.getWindowBounds', { windowId });
      return bounds.width === 1280 && bounds.height === 800;
    }, '1280×800 browser window (check desktop/work area size)', config.timeout);
    // Chrome's GTK client-side shadow is included in CDP outer bounds. Exclude
    // that invisible margin so neither desktop panels nor shadows enter the PNG.
    const initialBounds = (await cdp.call('Browser.getWindowBounds', { windowId })).bounds;
    const { stdout: tree } = await execFile('xwininfo', ['-root', '-tree'], { timeout: 5000 });
    const nativeId = nativeWindowId(tree, initialBounds);
    const { stdout: properties } = await execFile('xprop', ['-id', nativeId, '_GTK_FRAME_EXTENTS'], { timeout: 5000 });
    const frame = frameInsets(properties);
    const requiredWidth = 1280 + frame.left + frame.right;
    const requiredHeight = 800 + frame.top + frame.bottom + config.tabStripHeight;
    if (requiredWidth !== 1280 || requiredHeight !== 800) {
      await cdp.call('Browser.setWindowBounds', { windowId, bounds: { width: requiredWidth, height: requiredHeight } });
      await waitFor(async () => {
        const { bounds } = await cdp.call('Browser.getWindowBounds', { windowId });
        return bounds.width === requiredWidth && bounds.height === requiredHeight;
      }, '1280×800 visible browser area excluding GTK shadow', config.timeout);
    }
    progress('Очікування підстановки адреси та графіка ДТЕК…');
    await waitForDtekPage(cdp, page, worker, address, config.timeout, progress);
    console.log(`Removed ${await evaluate(page, `(${shortenMessage.toString()})(${literal(config['message-selector'])})`)} message paragraphs.`);
    const geometry = await evaluate(page, `(() => {
      const style = document.createElement('style');
      style.textContent = 'html { overflow-y: scroll !important; } ::-webkit-scrollbar { width: 12px; } ::-webkit-scrollbar-thumb { background: #888; border: 2px solid white; border-radius: 8px; } ::-webkit-scrollbar-track { background: white; }';
      document.head.append(style); window.scrollTo(0, 0);
      return {dpr:devicePixelRatio, width:screen.width, height:screen.height};
    })()`);
    if (geometry.dpr !== 1 || geometry.width < 1280 || geometry.height < 800) {
      throw new Error('Use display scale 100%, --force-device-scale-factor=1, and a desktop at least 1280×800.');
    }
    const capture = async (language, screen) => {
      progress(`${language}: знімання ${screen}…`);
      await evaluate(popup, 'document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))');
      await sleep(config.delay);
      const { bounds: outerBounds } = await cdp.call('Browser.getWindowBounds', { windowId });
      const bounds = visibleBounds(outerBounds, frame, config.tabStripHeight);
      if (bounds.left < 0 || bounds.top < 0 ||
          bounds.left + 1280 > geometry.width || bounds.top + 800 > geometry.height) throw new Error('Browser moved/resized or is outside the screen.');
      const directory = join(config.output, language, 'screenshots');
      await mkdir(directory, { recursive: true });
      const file = join(directory, `${screen}.png`);
      const temporary = join(directory, `.${screen}-${process.pid}.png`);
      try {
        await captureDesktop(temporary, bounds, backend);
        if (config.tabStripHeight > 0) await fillToolbarCorners(temporary);
        const size = pngSize(await readFile(temporary));
        if (size.width !== 1280 || size.height !== 800) throw new Error(`Unexpected PNG dimensions: ${literal(size)}`);
        await verifyCaptureContent(temporary);
        await rename(temporary, file);
      } finally { await rm(temporary, { force: true }); }
      console.log(file);
    };
    const click = selector => evaluate(popup, `(() => {
      const element = document.querySelector(${literal(selector)});
      if (!element || element.disabled) throw new Error('Unavailable control: ' + ${literal(selector)});
      element.click();
    })()`);
    const visible = selector => waitFor(() => evaluate(popup,
      `!!document.querySelector(${literal(selector)})?.getClientRects().length`), selector, config.timeout);
    for (const language of config.languages) {
      progress(`${language}: відкриття popup на панелі інструментів…`);
      changedLanguage = true;
      await evaluate(worker, `chrome.storage.local.set({interfaceLanguage:${literal(language)}})`);
      await evaluate(worker, `chrome.windows.update(${tab.windowId}, {focused:true})`);
      await evaluate(worker, `chrome.action.openPopup({windowId:${tab.windowId}})`);
      const popupTarget = await waitFor(async () => (await cdp.targets()).find(t =>
        t.url === `chrome-extension://${extensionId}/popup.html` && t.type !== 'service_worker'), 'action popup', config.timeout);
      popup = await cdp.attach(popupTarget.targetId);
      await visible('#home-view');
      await waitFor(() => evaluate(popup, "!document.querySelector('#open-settings').disabled"), 'popup ready', config.timeout);
      if (config.date) {
        await evaluate(popup, `(() => {
          const input = document.getElementById('schedule-date');
          input.value = I18n.formatDate(${literal(config.date)});
          input.dispatchEvent(new Event('input', {bubbles:true}));
          input.dispatchEvent(new Event('change', {bubbles:true}));
        })()`);
      }
      await waitFor(() => evaluate(popup, "!!document.querySelector('.share-schedule:not(:disabled)')"), 'shareable schedule (choose --date with cached data)', config.timeout);
      await capture(language, screens[0]);
      await click('.share-schedule:not(:disabled)');
      await visible('#share-qr svg');
      await capture(language, screens[1]);
      await click('#nav-back');
      await click('#date-tomorrow');
      await click('#date-picker-toggle');
      await visible('#date-calendar');
      await capture(language, screens[2]);
      await click('#date-picker-toggle');
      await click('#open-settings');
      await visible('#settings-view');
      await capture(language, screens[3]);
      await click('#open-archives');
      await visible('#archives-view');
      await capture(language, screens[4]);
      await closePopup();
    }
  } finally {
    await closePopup();
    try {
      if (worker && changedLanguage) {
        if (Object.hasOwn(originalLanguage, 'interfaceLanguage')) await evaluate(worker, `chrome.storage.local.set(${literal(originalLanguage)})`);
        else await evaluate(worker, "chrome.storage.local.remove('interfaceLanguage')");
      }
    } finally {
      try { if (worker && tabId != null) await evaluate(worker, `chrome.tabs.remove(${tabId})`); }
      finally {
        try {
          for (const targetId of controllers) await cdp.call('Target.closeTarget', { targetId });
        } finally { cdp.close(); }
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { await main(options(process.argv.slice(2))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
