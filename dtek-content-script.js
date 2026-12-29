(function() {
  'use strict';

  let attempt;
  let running;
  let lastResult = null;
  let refreshSequence = 0;
  let lastInteraction = -Infinity;
  const ownership = new PageOwnership(() => attempt?.cancel());
  const scheduleStatus = DtekSchedule.pageStatus(document);
  const statusReported = reportScheduleStatus();

  async function reportScheduleStatus() {
    if (!scheduleStatus) return;
    try {
      await chrome.runtime.sendMessage({ type: 'dtek-schedule-status', status: scheduleStatus, observedAt: Date.now() });
    } catch { /* The extension may have been disabled. */ }
  }

  function start(force = false, draft = null, options = {}) {
    if (force && !ownership.claim()) return Promise.resolve({ ok: false });
    attempt?.cancel();
    attempt = createAttempt(draft, options);
    const active = attempt;
    lastResult = null;
    const current = active.run().then(result => {
      result ||= { ok: false };
      if (attempt === active) lastResult = { ...result, addressId: active.addressId() };
      return result;
    });
    running = current;
    current.finally(() => { if (running === current) running = null; });
    return current;
  }

  function pageFields() {
    const region = DtekSites.forUrl(location.href);
    const value = id => { const input = document.getElementById(id); return input && !input.disabled ? input.value.trim() : ''; };
    return { region: region.id, city: region.city || value('city'), street: value('street'), house: value('house_num') };
  }
  function queueFromRaw(raw) {
    const groups = raw.split(',').map(value => value.trim().match(/^(?:GPV)?(\d+(?:\.\d+)?)$/)?.[1]);
    return groups.length && groups.every(Boolean) ? [...new Set(groups)].join(', ') : '';
  }

  function pageQueue() {
    const input = document.getElementById('house_num');
    if (!input || input.disabled || !input.value.trim()) return '';
    const raw = input.getAttribute('data-key-group');
    return raw == null ? (attempt?.queue() || '') : queueFromRaw(raw);
  }
  function viewMatches(address, scope, queue) {
    return AddressIdentity.matchesView(address, { ...pageFields(), queue: pageQueue() }, scope, queue);
  }
  function resumeAutomaticRefresh() {
    if (document.visibilityState !== 'visible' || !chrome.runtime?.id) return;
    try { chrome.runtime.sendMessage({ type: 'resume-auto-refresh' }).catch(() => {}); } catch { /* Disabled extension. */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') lastInteraction = -Infinity;
    else resumeAutomaticRefresh();
  });
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'keydown', 'input', 'change']) document.addEventListener(type, event => {
    if (event.isTrusted && event.target.closest?.('#city, #street, #house_num, .discon-input-wrapper, .autocomplete-items')) {
      lastInteraction = Date.now();
      if (attempt?.automatic()) attempt.cancel();
      try { chrome.runtime.sendMessage({ type: 'cancel-auto-refresh' }).catch(() => {}); } catch { /* Disabled extension. */ }
    }
  }, true);

  // Keep this listener even while another copy owns the page, so opening this
  // copy's popup can explicitly take over without reinjecting content scripts.
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!chrome.runtime?.id) { attempt?.cancel(); return; }
    if (sender.url !== chrome.runtime.getURL('popup.html') &&
        sender.url !== chrome.runtime.getURL('background.js')) return;
    if (message?.type === 'read-address-page') {
      sendResponse({ ok: true, pageToken: ownership.token, fields: pageFields(), queue: pageQueue() });
      return;
    }
    if (message?.type === 'view-address-page') {
      const address = message.address;
      const scope = message.viewScope ?? 'address';
      const queue = message.viewQueue ?? '';
      if (sender.url !== chrome.runtime.getURL('background.js') || !address ||
          !['address', 'region', 'city', 'queue'].includes(scope) ||
          scope === 'queue' && (typeof queue !== 'string' || !queueFromRaw(queue)) ||
          address.region !== DtekSites.forUrl(location.href)?.id ||
          ['city', 'street', 'house'].some(key => typeof address[key] !== 'string' || !address[key].trim() || address[key].length > 300)) {
        sendResponse({ ok: false }); return;
      }
      if (scope === 'region' || scheduleStatus === 'emergency') {
        attempt?.cancel();
        sendResponse({ ok: true }); return;
      }
      if (!running && viewMatches(address, scope, queue)) { sendResponse({ ok: true }); return; }
      (async () => {
        if (running) await running;
        if (viewMatches(address, scope, queue)) return { ok: true };
        return start(true, null, { address, viewOnly: true, viewScope: scope, viewQueue: queue });
      })().then(sendResponse, () => sendResponse({ ok: false }));
      return true;
    }
    if (message?.type === 'auto-refresh-state') {
      sendResponse({ owner: ownership.owns(), busy: !!running,
        editing: Date.now() - lastInteraction < 30000, visible: document.visibilityState === 'visible',
        fields: pageFields(), pageToken: ownership.token, lastResult });
      return;
    }
    if (message?.type === 'stop-auto-refresh') {
      if (attempt?.automatic()) attempt.cancel();
      sendResponse({ ok: true }); return;
    }
    if (message?.type === 'end-auto-refresh') {
      attempt?.endBackground();
      sendResponse({ ok: true }); return;
    }
    if (message?.type === 'auto-refresh-address') {
      if (sender.url !== chrome.runtime.getURL('background.js') || !ownership.owns() || running ||
          Date.now() - lastInteraction < 30000 || message.pageToken !== ownership.token ||
          message.address?.region !== DtekSites.forUrl(location.href)?.id) {
        sendResponse({ ok: false }); return;
      }
      start(false, null, { automatic: true, background: true, address: message.address }).then(sendResponse);
      return true;
    }
    if (message?.type === 'capture-address-schedule') {
      if (message.pageToken !== ownership.token) { sendResponse({ ok: false }); return; }
      // The popup has already awaited its latest preview. Do not wait for an
      // automatic run here: its worker request may be queued behind capture.
      try { sendResponse(attempt?.capture(message.address) || { ok: false }); }
      catch { sendResponse({ ok: false }); }
      return;
    }
    if (message?.type === 'preview-address-draft') {
      const fields = message.fields;
      if (!fields || fields.region !== DtekSites.forUrl(location.href)?.id ||
          ['city', 'street', 'house'].some(key => typeof fields[key] !== 'string' || fields[key].length > 300)) {
        sendResponse({ ok: false }); return;
      }
      start(true, { ...fields }).then(sendResponse);
      return true;
    }
    if (message?.type === 'claim-address-page') {
      const ok = ownership.claim();
      attempt?.cancel();
      sendResponse({ ok, pageToken: ownership.token });
      return;
    }
    if (message?.type !== 'refresh-address-schedule') return;
    if (ownership.owns() && attempt?.manual()) return;
    if (ownership.owns()) {
      (async () => {
        if (running) await running;
        return attempt?.refresh() || { ok: false };
      })().then(sendResponse);
    } else start(true).then(sendResponse);
    return true;
  });

  function createAttempt(draft, options) {
    const refreshToken = `${ownership.token}:${++refreshSequence}`;
    let reportingRefresh = false;
    let notifyReady = false;
    let attached = false;
    let watcher;
    let manuallyStopped = false;
    const controller = new AbortController();
    const { signal } = controller;
    const fieldTimeout = 10000;
    let selectedQueue = '';
    let selectedFields;
    let addressId = null;
    let missingField = null;

    function contextInvalidated(error) {
      return !chrome.runtime?.id || error?.message?.includes('Extension context invalidated');
    }

    // Only real interaction cancels automation; our synthetic events must not cancel it.
    function onInteraction(event) {
      if (event.isTrusted && event.target.closest?.(
        '#city, #street, #house_num, .discon-input-wrapper, .autocomplete-items'
      )) { manuallyStopped = true; controller.abort(); }
    }

    const interactionEvents = ['pointerdown', 'mousedown', 'touchstart', 'keydown', 'input', 'change'];
    for (const type of interactionEvents) {
      document.addEventListener(type, onInteraction, { capture: true, signal });
    }

    function pause(ms) {
      return new Promise(resolve => {
        const done = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        signal.addEventListener('abort', done, { once: true });
        if (signal.aborted) done();
      });
    }

    async function waitFor(read, deadline) {
      while (!signal.aborted && Date.now() < deadline) {
        const result = read();
        if (result) return result;
        await pause(50);
      }
      return null;
    }

    function plain(value) {
      return value.normalize('NFKC').toLocaleLowerCase('uk').trim()
        .replace(/[’'`ʼ]/g, "'").replace(/\s+/g, ' ');
    }

    function normalize(value, house) {
      value = plain(value);
      if (house) {
        const letters = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', i: 'і', k: 'к',
          m: 'м', o: 'о', p: 'р', t: 'т', x: 'х' };
        // Keep slashes and hyphens: 17/1 and 171 are different buildings.
        return value.replace(/[abcehikmoptx]/g, letter => letters[letter]).replace(/[\s.]/g, '');
      }
      return geographicName(value);
    }

    function geographicName(value) {
      return value.replace(/\([^)]*\)/g, ' ')
        .replace(/(^|\s)(?:м\.|с\.|смт\.?|місто|село|селище|вул\.?|вулиця|пров\.?|провулок|просп\.?|проспект|бул\.?|бульвар|площа|пл\.)(?=\s|$)/gi, ' ')
        .replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function distance(left, right) {
      let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
      for (let i = 1; i <= left.length; i++) {
        const row = [i];
        for (let j = 1; j <= right.length; j++) {
          row[j] = Math.min(row[j - 1] + 1, previous[j] + 1,
            previous[j - 1] + Number(left[i - 1] !== right[j - 1]));
        }
        previous = row;
      }
      return previous[right.length];
    }

    function bestMatch(values, target, house) {
      const wanted = normalize(target, house);
      if (!wanted) return null;
      let best = null;
      for (const value of values) {
        const candidate = normalize(value, house);
        if (!candidate) continue;
        // A similar spelling must never turn house 17 into house 1 or 117.
        if (house && wanted.match(/^\d+/)?.[0] !== candidate.match(/^\d+/)?.[0]) continue;
        const score = distance(wanted, candidate) / Math.max(wanted.length, candidate.length);
        if ((house || draft || options.automatic || options.viewOnly) && score !== 0) continue;
        const tie = distance(plain(target), plain(value));
        if (score <= 0.45 && (!best || score < best.score ||
            (score === best.score && tie < best.tie))) {
          best = { value, score, tie };
        }
      }
      return best;
    }

    function queriesFor(value, house) {
      // Preserve complete words and their spelling. Commit the site's canonical
      // label only by clicking; normalization is for comparing candidates.
      const name = house ? value : geographicName(value);
      const words = name.trim().split(/\s+/).filter(Boolean);
      const queries = words.map((_, index) => words.slice(0, index + 1).join(' '));
      // Search by number first: the site's substring search does not normalize
      // 17А / 17 А / 17A, even though they identify the same building. Compare
      // the returned full labels before clicking any option.
      const number = house && name.trim().match(/^\d+/)?.[0];
      return [...new Set([...(number ? [number] : []), ...queries])];
    }

    function optionsFor(input) {
      const list = document.getElementById(input.id + 'autocomplete-list');
      return list ? Array.from(list.children).filter(item => item.tagName === 'DIV') : [];
    }

    function optionValue(item) {
      // The visible label may be lowercased/highlighted; the hidden value is canonical.
      return item.querySelector('input[type="hidden"]')?.value || item.textContent.trim();
    }

    function listStatus(field) {
      return new Promise(resolve => {
        const requestId = crypto.randomUUID();
        const finish = result => {
          clearTimeout(timer);
          document.removeEventListener('ua-shutdowns-list-status', onStatus);
          signal.removeEventListener('abort', onAbort);
          resolve(result);
        };
        const onAbort = () => finish(null);
        const onStatus = event => {
          let result;
          try { result = JSON.parse(event.detail); } catch { return; }
          if (result?.requestId === requestId) finish(result);
        };
        const timer = setTimeout(() => finish(null), 250);
        document.addEventListener('ua-shutdowns-list-status', onStatus);
        signal.addEventListener('abort', onAbort, { once: true });
        if (signal.aborted) { finish(null); return; }
        document.dispatchEvent(new CustomEvent('ua-shutdowns-list-query', { detail: JSON.stringify({ requestId, field }) }));
      });
    }

    async function waitForList(field, deadline) {
      let list;
      do {
        list = await listStatus(field.id);
        if (!list || list.state !== 'loading' || signal.aborted) return list;
        await pause(50);
      } while (!signal.aborted && Date.now() < deadline);
      return list;
    }

    async function absentFromList(field, status) {
      const list = status === undefined ? await listStatus(field.id) : status;
      if (signal.aborted || list?.state !== 'ready' || !Array.isArray(list.values) ||
          list.values.some(value => typeof value !== 'string') || bestMatch(list.values, field.value, field.house)?.score === 0) return false;
      missingField = field.id === 'house_num' ? 'house' : field.id;
      return true;
    }

    async function search(input, query, deadline) {
      if (signal.aborted || Date.now() >= deadline) return [];
      const key = query.slice(-1);
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      input.value = query;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
      await waitFor(() => optionsFor(input).length, Math.min(deadline, Date.now() + 350));
      return signal.aborted ? [] : optionsFor(input);
    }

    async function selectField(field) {
      const deadline = Date.now() + fieldTimeout;
      const list = await waitForList(field, deadline);
      if (signal.aborted || list && list.state !== 'ready') return false;
      if (await absentFromList(field, list)) return false;
      const input = await waitFor(() => {
        const element = document.getElementById(field.id);
        // Page-owned JavaScript properties are not shared with extension isolated worlds.
        return element && !element.disabled && element.classList.contains('active') && element;
      }, deadline);
      if (!input || signal.aborted) { if (!signal.aborted) await absentFromList(field); return false; }

      const originalValue = input.value;
      const candidates = new Map();
      let lastQuery;
      let options = [];
      let selected = false;
      try {
        do {
          for (const query of queriesFor(field.value, field.house)) {
            if (signal.aborted || Date.now() >= deadline) break;
            lastQuery = query;
            options = await search(input, query, deadline);
            for (const option of options) {
              candidates.set(optionValue(option), query);
            }
            if (bestMatch(candidates.keys(), field.value, field.house)?.score === 0) break;
          }
          if (bestMatch(candidates.keys(), field.value, field.house)) break;
          if (await absentFromList(field)) return false;
          // The site can enable the house input before replacing its old
          // suggestions. Give the expected list the rest of the field deadline.
          await pause(100);
        } while (!signal.aborted && Date.now() < deadline);
        const best = bestMatch(candidates.keys(), field.value, field.house);
        if (!best || signal.aborted) return false;

        let option = options.find(item => optionValue(item) === best.value);
        if (!option) {
          // If the best fuzzy match came from an earlier search, reopen that same
          // fragment, preserving the site's original value and dependent lists.
          lastQuery = candidates.get(best.value);
          options = await search(input, lastQuery, deadline);
          option = options.find(item => optionValue(item) === best.value);
        }
        if (!option || signal.aborted) return false;
        if (field.house) {
          // Read the actual building option before the site's click handler removes it.
          const raw = option.querySelector('input[type="hidden"]')?.getAttribute?.('data-key-group') || '';
          selectedQueue = queueFromRaw(raw);
        }
        option.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        selected = true;
        return true;
      } finally {
        if (!selected && !signal.aborted && input.value === lastQuery) {
          input.value = originalValue;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    }

    function watchSchedule(address, fields) {
      // The site may replace or insert the schedule container after selection.
      const root = document.body || document.getElementById('discon-fact');
      if (!root || typeof MutationObserver !== 'function') return;
      const chosen = fields.map(field => [field.id, document.getElementById(field.id)?.value]);
      let timer;
      let stopped = false;
      let saving = Promise.resolve();
      const isScheduleNode = node => node?.id === 'discon-fact' ||
        node?.closest?.('#discon-fact') || node?.querySelector?.('#discon-fact');
      const observer = new MutationObserver(records => {
        if (!records.some(record => isScheduleNode(record.target) ||
            [...record.addedNodes, ...record.removedNodes].some(isScheduleNode))) return;
        clearTimeout(timer);
        timer = setTimeout(update, 250);
      });
      const matchesAddress = () => ownership.owns() && chosen.every(([id, value]) => document.getElementById(id)?.value === value);
      function stop() {
        if (stopped) return;
        stopped = true;
        observer.disconnect();
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', onVisibility);
        document.removeEventListener('input', onManualInput, true);
        document.removeEventListener('change', onManualInput, true);
        window.removeEventListener('pagehide', onPageHide);
      }
      function update() {
        // A popup refresh must wait for the latest read and its storage write,
        // including when an observer-triggered save is already in progress.
        saving = saving.then(async () => {
          if (stopped) return { ok: false };
          if (!chrome.runtime?.id) { stop(); return { ok: false }; }
          if (document.visibilityState !== 'visible' && !options.background) return { ok: false };
          if (!matchesAddress()) { stop(); return { ok: false }; }
          const schedules = DtekSchedule.readAll(document);
          if (!schedules.length) return { ok: false };
          const raw = document.getElementById('house_num')?.getAttribute('data-key-group');
          const queue = raw == null ? selectedQueue : queueFromRaw(raw);
          const response = await chrome.runtime.sendMessage({ type: 'save-address-queue', address, queue, schedules });
          if (!response?.ok) throw new Error(response?.error || I18n.t('schedule_storage_save_error'));
          return { ok: true };
        }).catch(error => {
          if (contextInvalidated(error)) { stop(); return { ok: false }; }
          console.warn('UA Shutdowns: schedule update could not be saved.', error);
          return { ok: false };
        });
        return saving;
      }
      function onVisibility() {
        observer.disconnect();
        clearTimeout(timer);
        if (stopped) return;
        if (!chrome.runtime?.id) { stop(); return; }
        if (document.visibilityState !== 'visible' && !options.background) return;
        if (!matchesAddress()) { stop(); return; }
        observer.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
        void update();
      }
      function onManualInput(event) {
        if (event.isTrusted && chosen.some(([id]) => event.target.id === id)) { manuallyStopped = true; stop(); }
      }
      function onPageHide(event) { if (!event.persisted) stop(); }
      document.addEventListener('visibilitychange', onVisibility);
      document.addEventListener('input', onManualInput, true);
      document.addEventListener('change', onManualInput, true);
      window.addEventListener('pagehide', onPageHide);
      onVisibility();
      return { update, stop, visibility: onVisibility };
    }

    async function setAddress() {
      try {
        await statusReported;
        await I18n.init();
        const url = new URL(location.href);
        const fragment = new URLSearchParams(url.hash.slice(1));
        const legacyAddressId = fragment.get('ua-shutdowns-address');
        const response = options.address ? { ok: true, address: options.address } : draft ? { ok: true, draft } :
          await chrome.runtime.sendMessage({ type: 'get-page-address', legacyAddressId, pageToken: ownership.token });
        if (response?.draft) {
          notifyReady = !draft;
          draft = response.draft;
        }
        if (!response?.ok) throw new Error(response?.error || I18n.t('address_website_load_error'));
        const address = draft || response.address;
        if (!address) return { ok: false };
        addressId = address.id || null;
        if (response.viewScope) { options.viewOnly = true; options.viewScope = response.viewScope; options.viewQueue = response.viewQueue || ''; }
        if (response.automatic) { options.automatic = true; options.background = true; }
        // The preferred copy may have claimed while this worker reply was in
        // flight. A fresh explicit navigation still takes precedence.
        if (response.takeOwnership && signal.aborted && !manuallyStopped && !attached) return start(true, draft);
        if (signal.aborted) return { ok: false };
        if (response.takeOwnership) ownership.claim();
        if (!await ownership.acquire(signal) || signal.aborted) return { ok: false };
        if (scheduleStatus === 'emergency') {
          if (response.showAddresses) await chrome.runtime.sendMessage({ type: 'address-schedule-ready', addressId });
          return { ok: options.viewOnly === true, emergency: true };
        }
        if (addressId && !options.viewOnly) {
          reportingRefresh = true;
          try { void chrome.runtime.sendMessage({ type: 'address-refresh-state', addressId, pageToken: ownership.token, refreshToken, loading: true }).catch(() => {}); }
          catch { /* A status update must not interrupt schedule loading. */ }
        }
        // Kyiv's site has only street and house fields; the settlement is fixed.
        // Do not apply an address from another city to similarly named Kyiv streets.
        const scope = options.viewScope || 'address';
        const matchesTarget = () => viewMatches(address, scope, options.viewQueue);
        if (options.viewOnly && matchesTarget()) return { ok: true };
        const isKyiv = /^(www\.)?dtek-kem\.com\.ua$/.test(location.hostname);
        if (isKyiv && normalize(address.city) !== normalize('Київ')) return;
        const fields = [
          ...(isKyiv ? [] : [{ id: 'city', value: address.city }]),
          ...(options.viewOnly && scope === 'city' ? [] : [
            { id: 'street', value: address.street },
            { id: 'house_num', value: address.house, house: true }
          ])
        ];
        let selection = fields;
        if (options.viewOnly) {
          const current = pageFields();
          const keys = { city: 'city', street: 'street', house_num: 'house' };
          const changed = fields.findIndex(field => !AddressIdentity.matchesPage(address,
            { ...address, [keys[field.id]]: current[keys[field.id]] }));
          // A changed group for the same complete address needs a fresh house selection.
          selection = changed < 0 ? (scope === 'queue' ? fields.slice(-1) : []) : fields.slice(changed);
        }
        for (const field of selection) {
          if (draft && !field.value.trim()) return { ok: true, complete: false };
          if (signal.aborted || !await selectField(field)) {
            if (!signal.aborted && missingField && (draft || address.id)) {
              await chrome.runtime.sendMessage({ type: 'address-selection-result', ...(draft ? { fields: draft } : { address }), missingField });
            }
            return { ok: false, notFound: !!missingField && !signal.aborted,
              ...(missingField && !signal.aborted ? { missingField } : {}) };
          }
          if (options.viewOnly && field.house) selectedFields = fields.map(item => [item.id, document.getElementById(item.id)?.value]);
          if (options.viewOnly && matchesTarget()) return { ok: true };
        }
        if ((draft || options.automatic) && fields.some(field => {
          const input = document.getElementById(field.id);
          return !input || input.disabled || normalize(input.value, field.house) !== normalize(field.value, field.house);
        })) return { ok: false, notFound: true };
        if (options.viewOnly && !matchesTarget()) return { ok: false, notFound: true };
        if (!signal.aborted) {
          selectedFields = fields.map(field => [field.id, document.getElementById(field.id)?.value]);
          if (options.viewOnly) return { ok: true };
          if (draft) {
            await chrome.runtime.sendMessage({ type: 'address-selection-result', fields: draft, missingField: null });
            return { ok: true, complete: true };
          }
          if (address.id) await chrome.runtime.sendMessage({ type: 'address-selection-result', address, missingField: null });
          watcher = watchSchedule(address, fields);
          const schedule = await waitFor(() => DtekSchedule.read(document), Date.now() + 3000);
          if (signal.aborted || !ownership.owns()) return { ok: false };
          const schedules = DtekSchedule.readAll(document);
          if (!selectedFields.every(([id, value]) => document.getElementById(id)?.value === value)) {
            watcher?.stop();
            return { ok: false };
          }
          if (options.automatic && !schedules.length) return { ok: false };
          const saved = await chrome.runtime.sendMessage({ type: 'save-address-queue', address, queue: selectedQueue, schedule, schedules });
          if (!saved?.ok) throw new Error(saved?.error || I18n.t('schedule_group_save_error'));
          if (response.showAddresses && ownership.owns()) {
            await chrome.runtime.sendMessage({ type: 'address-schedule-ready', addressId: address.id });
          }
          return { ok: true };
        }
      } catch (error) {
        if (!contextInvalidated(error)) console.warn('UA Shutdowns: automatic address selection stopped.', error);
      } finally {
        if (reportingRefresh && chrome.runtime?.id) {
          try { await chrome.runtime.sendMessage({ type: 'address-refresh-state', addressId, pageToken: ownership.token, refreshToken, loading: false }); }
          catch { /* The tab or extension may have closed during loading. */ }
        }
        if (notifyReady && !manuallyStopped && chrome.runtime?.id) {
          try { chrome.runtime.sendMessage({ type: 'address-setup-ready' }).catch(() => {}); }
          catch { /* The extension may have been disabled during selection. */ }
        }
        // Only a new explicit request can restart this attempt.
        controller.abort();
      }
    }

    function capture(address, claim = true) {
      const region = DtekSites.forUrl(location.href);
      if (!address || region?.id !== address.region) return { ok: false };
      const fields = [
        ...(region.city ? [] : [{ id: 'city', value: address.city }]),
        { id: 'street', value: address.street },
        { id: 'house_num', value: address.house, house: true }
      ];
      if (region.city && normalize(address.city) !== normalize(region.city) ||
          fields.some(field => {
            const input = document.getElementById(field.id);
            return !input || input.disabled || !input.value.trim() ||
              normalize(input.value, field.house) !== normalize(field.value, field.house);
          })) return { ok: false };
      const raw = document.getElementById('house_num')?.getAttribute('data-key-group');
      const previousSelection = selectedFields?.every(([id, value]) => document.getElementById(id)?.value === value);
      const queue = raw == null ? (previousSelection ? selectedQueue : '') : queueFromRaw(raw);
      const schedule = DtekSchedule.read(document);
      const schedules = DtekSchedule.readAll(document);
      if (claim ? !ownership.claim() : !ownership.owns()) return { ok: false };
      attached = true;
      controller.abort();
      watcher?.stop();
      manuallyStopped = false;
      selectedQueue = queue;
      watcher = watchSchedule(address, fields);
      return { ok: true, queue, schedule, schedules };
    }

    return {
      run: setAddress,
      capture,
      cancel() { controller.abort(); watcher?.stop(); },
      manual: () => manuallyStopped,
      automatic: () => options.automatic === true,
      addressId: () => addressId,
      queue: () => selectedFields?.every(([id, value]) => document.getElementById(id)?.value === value) ? selectedQueue : '',
      endBackground() { options.background = false; watcher?.visibility(); },
      refresh: () => scheduleStatus === 'emergency' ? { ok: false, emergency: true } : watcher?.update()
    };
  }

  void start().then(resumeAutomaticRefresh);
})();
