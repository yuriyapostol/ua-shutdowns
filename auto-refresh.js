'use strict';

const AutoRefresh = (() => {
  const alarmName = 'refresh-open-schedules';
  const key = tabId => `automatic-refresh:${tabId}`;
  const attemptsKey = 'automatic-refresh-attempts';
  const generations = new Map();
  const claimed = new Set();
  const ownedKey = tabId => `automatic-refresh-owned:${tabId}`;
  const issueKey = addressId => `automatic-refresh-issue:${addressId}`;
  async function needsTab(address) {
    await chrome.storage.session.set({ [issueKey(address.id)]: {
      revision: address.revision, observedAt: DtekSchedule.lastUpdatedAt(address)
    } });
  }
  async function needsTabs(ids) {
    const addresses = await AddressSettings.list();
    const minutes = await preferences();
    for (const address of addresses) {
      if (minutes && ids.includes(address.id) && dueAt(address, minutes) <= Date.now()) await needsTab(address);
    }
  }
  async function activated(tabId) {
    // Remember synchronously: activation may race with the final storage read.
    claimed.add(tabId);
    await chrome.storage.session.remove(ownedKey(tabId));
    await resume(tabId);
  }
  async function closeOwned(tabId) {
    const generation = generations.get(tabId) || 0;
    const owned = (await chrome.storage.session.get(ownedKey(tabId)))[ownedKey(tabId)];
    if (!owned) return;
    try {
      const tab = await chrome.tabs.get(tabId);
      if ((generations.get(tabId) || 0) === generation && !claimed.has(tabId) && !tab.active && (validPage(tab.url) || !tab.url || tab.url === 'about:blank')) await chrome.tabs.remove(tabId);
    } catch { /* The user may already have closed the temporary tab. */ }
    await chrome.storage.session.remove(ownedKey(tabId));
  }
  let inFlight = null;
  let resumeRequested = false;
  let configuration = Promise.resolve();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const validPage = (url, region) => !!DtekSites.forUrl(url) &&
    (!region || DtekSites.forUrl(url).id === region) && new URL(url).pathname.startsWith('/ua/shutdowns');
  const attemptFor = (address, attempts) => {
    const attempt = attempts[address.id];
    return attempt && attempt.observedAt === DtekSchedule.lastUpdatedAt(address) &&
      attempt.revision === address.revision && Number.isFinite(attempt.lastAt) &&
      Number.isInteger(attempt.count) && attempt.count >= 1 && attempt.count <= 3 ? attempt : null;
  };
  const dueAt = (address, minutes, attempts = {}) => {
    const attempt = attemptFor(address, attempts);
    if (attempt) return attempt.lastAt + (!attempt.missingField && !attempt.emergency && attempt.count < 3 ? 1 : minutes) * 60000;
    const updated = DtekSchedule.lastUpdatedAt(address);
    if (address.lookupIssue && address.lookupIssue.revision === address.revision && Number.isFinite(address.lookupIssue.checkedAt)) {
      return Math.max(updated ?? 0, address.lookupIssue.checkedAt) + minutes * 60000;
    }
    return updated === null ? 0 : updated + minutes * 60000;
  };
  async function recordAttempt(address) {
    const attempts = (await chrome.storage.session.get(attemptsKey))[attemptsKey] || {};
    const previous = attemptFor(address, attempts);
    attempts[address.id] = { count: previous && !previous.missingField && !previous.emergency && previous.count < 3 ? previous.count + 1 : 1,
      lastAt: Date.now(), observedAt: DtekSchedule.lastUpdatedAt(address), revision: address.revision };
    await chrome.storage.session.set({ [attemptsKey]: attempts });
  }
  async function finishAttempt(address) {
    const attempts = (await chrome.storage.session.get(attemptsKey))[attemptsKey] || {};
    const attempt = attemptFor(address, attempts);
    if (!attempt) return;
    attempt.lastAt = Date.now();
    await chrome.storage.session.set({ [attemptsKey]: attempts });
  }
  async function succeeded(address) {
    const attempts = (await chrome.storage.session.get(attemptsKey))[attemptsKey] || {};
    await chrome.storage.session.remove(issueKey(address.id));
    delete attempts[address.id];
    await chrome.storage.session.set({ [attemptsKey]: attempts });
  }
  async function unavailable(address, result) {
    const emergency = result?.emergency === true;
    if (!emergency && !['city', 'street', 'house'].includes(result?.missingField)) return;
    const attempts = (await chrome.storage.session.get(attemptsKey))[attemptsKey] || {};
    if (attempts[address.id]) {
      if (emergency) {
        attempts[address.id].emergency = true;
        await chrome.storage.session.remove(issueKey(address.id));
      } else attempts[address.id].missingField = result.missingField;
      await chrome.storage.session.set({ [attemptsKey]: attempts });
    }
  }
  const idle = state => state?.owner && !state.busy && !state.editing;

  function control(tabId, type, details = {}) {
    try { void chrome.tabs.sendMessage(tabId, { type, ...details }, { frameId: 0 }).catch(() => {}); }
    catch { /* A closed or frozen page must not block other tabs. */ }
  }
  async function cancel(tabId) {
    generations.set(tabId, (generations.get(tabId) || 0) + 1);
    await chrome.storage.session.remove(key(tabId));
    await chrome.storage.session.remove(ownedKey(tabId));
    control(tabId, 'stop-auto-refresh');
  }
  async function preferences() { return (await AddressSettings.loadPreferences()).autoRefreshMinutes; }
  function configure() {
    configuration = configuration.catch(() => {}).then(async () => {
      const minutes = await preferences();
      if (!minutes) {
        await chrome.alarms.clear(alarmName);
        await chrome.storage.session.remove(attemptsKey);
        const session = await chrome.storage.session.get(null);
        for (const name of Object.keys(session)) {
          if (name.startsWith('automatic-refresh-issue:')) await chrome.storage.session.remove(name);
          if (!name.startsWith('automatic-refresh:')) continue;
          const tabId = Number(name.split(':')[1]);
          await closeOwned(tabId);
          await cancel(tabId);
        }
        return;
      }
      const addresses = (await AddressSettings.list()).filter(address => DtekSites.get(address.region));
      if (!addresses.length) { await chrome.alarms.clear(alarmName); return; }
      const attempts = (await chrome.storage.session.get(attemptsKey))[attemptsKey] || {};
      // Retry failed reads after a minute, up to three attempts per cycle.
      // After the third failure, wait for the configured refresh interval.
      const when = Math.max(Date.now() + 60000, Math.min(...addresses.map(address => dueAt(address, minutes, attempts))));
      const alarm = await chrome.alarms.get(alarmName);
      if (!alarm || alarm.periodInMinutes || alarm.scheduledTime <= Date.now() || alarm.scheduledTime > when) {
        await chrome.alarms.create(alarmName, { when });
      }
    });
    return configuration;
  }
  async function timedMessage(tabId, message) {
    let timer;
    try {
      return await Promise.race([
        chrome.tabs.sendMessage(tabId, message, { frameId: 0 }),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 45000); })
      ]);
    } finally { clearTimeout(timer); }
  }
  async function probe(tabId) {
    try { return await timedMessage(tabId, { type: 'auto-refresh-state' }); }
    catch { return null; }
  }
  async function ready(tabId, region, current, previousToken) {
    const deadline = Date.now() + 45000;
    while (current() && Date.now() < deadline) {
      const tab = await chrome.tabs.get(tabId);
      if ((!tab.url || tab.url === 'about:blank') && validPage(tab.pendingUrl, region)) { await pause(500); continue; }
      if (!validPage(tab.url) || tab.frozen) return null;
      const state = await probe(tabId);
      if (!validPage(tab.url, region)) {
        // tabs.update can resolve while url still names the previous document.
        if (state?.pageToken !== previousToken && !validPage(tab.pendingUrl, region)) return null;
        await pause(500);
        continue;
      }
      if (tab.status !== 'loading' && !tab.discarded && state && !state.busy && state.pageToken !== previousToken) return state;
      await pause(500);
    }
    return null;
  }
  async function refreshTab(tab, job) {
    const generation = generations.get(tab.id) || 0;
    const current = () => (generations.get(tab.id) || 0) === generation;
    const persist = async () => {
      if (!current()) return false;
      await chrome.storage.session.set({ [key(tab.id)]: job });
      if (!current()) { await chrome.storage.session.remove(key(tab.id)); return false; }
      return true;
    };
    let state;
    const bind = async address => {
      if (!current()) return false;
      await chrome.storage.session.set({ [AddressNavigation.key(tab.id)]: {
        id: address.id, region: address.region, pending: true, previousPageToken: state?.pageToken || null
      } });
      return current();
    };
    const load = async (region, address) => {
      const latest = await chrome.tabs.get(tab.id);
      if ((!(job.creating && (!latest.url || latest.url === 'about:blank')) && !validPage(latest.url, job.region)) || !current() || !await preferences()) return false;
      state = latest.discarded || job.creating ? null : await probe(tab.id);
      if ((!latest.discarded && !job.creating && !idle(state)) || await AddressSetup.forPage(tab.id, latest.url)) return false;
      job.region = region;
      job.loading = true;
      if (!await persist() || address && !await bind(address)) return false;
      if (!current() || !latest.discarded && !job.creating && !idle(await probe(tab.id))) return false;
      if (validPage(latest.url, region)) await chrome.tabs.reload(tab.id);
      else await chrome.tabs.update(tab.id, { url: DtekSites.get(region).url });
      const loaded = await ready(tab.id, region, current, state?.pageToken || null);
      if (!current()) return false;
      if (!idle(loaded)) return false;
      state = loaded;
      job.loading = false;
      delete job.creating;
      return persist();
    };
    try {
      while (current() && job.remaining.length) {
        const minutes = await preferences();
        if (!minutes) return;
        const saved = (await AddressSettings.list()).find(address => address.id === job.remaining[0]);
        const attempts = (await chrome.storage.session.get(attemptsKey))[attemptsKey] || {};
        if (!saved || !DtekSites.get(saved.region) || dueAt(saved, minutes, attempts) > Date.now()) {
          job.remaining.shift(); if (!await persist()) return; continue;
        }
        const latest = await chrome.tabs.get(tab.id);
        if (!(job.creating && (!latest.url || latest.url === 'about:blank')) && !validPage(latest.url, job.region)) { await cancel(tab.id); return; }
        if (latest.frozen) {
          try {
            await chrome.tabs.reload(tab.id);
            if (!await ready(tab.id, job.region, current, null)) { await needsTabs(job.remaining); return; }
          } catch { await needsTabs(job.remaining); return; }
        } else if (!job.creating && latest.status === 'loading') return;
        state = latest.discarded || job.creating ? null : await probe(tab.id);
        if ((!latest.discarded && !job.creating && !idle(state)) || await AddressSetup.forPage(tab.id, latest.url)) return;
        await recordAttempt(saved);
        try {
          // Use the same fresh-document path as manual refresh for every address.
          // Reusing a form can leave pending site requests and dependent house
          // suggestions from its previous address.
          if (!await load(saved.region, saved)) { if (current()) await needsTabs(job.remaining); return; }
          const fresh = (await AddressSettings.list()).find(address => address.id === saved.id);
          // Shared group archives can acquire a fresh timestamp from another
          // address. Only skip selection if this document also shows our address.
          if (state.lastResult?.addressId === saved.id) {
            if (state.lastResult.ok && AddressIdentity.matchesPage(saved, state.fields)) await succeeded(saved);
            else { await unavailable(saved, state.lastResult); control(tab.id, 'stop-auto-refresh'); }
          } else if (fresh && dueAt(fresh, minutes) > Date.now() && AddressIdentity.matchesPage(saved, state.fields)) {
            await succeeded(saved);
          } else {
            control(tab.id, 'stop-auto-refresh');
            const result = await timedMessage(tab.id, { type: 'auto-refresh-address', address: saved, pageToken: state.pageToken });
            if (!current()) return;
            if (result?.ok) await succeeded(saved);
            else { await unavailable(saved, result); control(tab.id, 'stop-auto-refresh'); }
          }
        } finally { await finishAttempt(saved); }
        job.remaining.shift();
        if (!await persist()) return;
      }
      if (current()) await chrome.storage.session.remove(key(tab.id));
    } finally {
      control(tab.id, 'end-auto-refresh');
      const owned = (await chrome.storage.session.get(ownedKey(tab.id)))[ownedKey(tab.id)];
      if (owned && current()) {
        await chrome.storage.session.remove(key(tab.id));
        await closeOwned(tab.id);
      }
    }
  }
  async function refreshTemporary(due) {
    let tab;
    try {
      tab = await chrome.tabs.create({ url: 'about:blank', active: false });
      if (!Number.isInteger(tab?.id)) throw new Error('No tab was created');
      await chrome.storage.session.set({ [ownedKey(tab.id)]: true });
      const job = { version: 3, region: due[0].region, remaining: due.map(address => address.id), creating: true };
      await chrome.storage.session.set({ [key(tab.id)]: job });
      await refreshTab(tab, job);
    } catch (error) {
      await needsTabs(due.map(address => address.id));
      if (tab?.id != null) { await closeOwned(tab.id); await cancel(tab.id); }
      console.warn('UA Shutdowns: background tab could not refresh schedules.', error);
    }
  }
  async function work(resumeOnly) {
    const minutes = await preferences();
    if (!minutes) return;
    const matches = DtekSites.regions.map(region => `https://*.${region.host}/ua/shutdowns*`);
    const tabs = (await chrome.tabs.query({ url: matches })).filter(tab => validPage(tab.url));
    const addresses = await AddressSettings.list();
    const session = await chrome.storage.session.get(null);
    const reserved = new Set();
    const queued = new Set();
    for (const [name, job] of Object.entries(session)) {
      if (!name.startsWith('automatic-refresh:')) continue;
      const tabId = Number(name.split(':')[1]);
      let tab = tabs.find(tab => tab.id === tabId);
      if (!tab && job.creating) {
        try {
          const pending = await chrome.tabs.get(tabId);
          if (!pending.url || pending.url === 'about:blank') { tab = pending; tabs.push(tab); }
        } catch { /* The temporary tab was closed. */ }
      }
      if (job.version !== 3 || !tab || !validPage(tab.url, job.region) && !(job.loading && validPage(tab.pendingUrl, job.region)) && !(job.creating && (!tab.url || tab.url === 'about:blank'))) { await cancel(tabId); continue; }
      reserved.add(tabId);
      job.remaining.forEach(id => queued.add(id));
      try { if (validPage(tab.url, job.region) || job.creating) await refreshTab(tab, job); }
      catch (error) { console.warn('UA Shutdowns: automatic refresh stopped for a tab.', error); }
    }
    if (resumeOnly) return;
    const due = addresses.filter(address => DtekSites.get(address.region) && !queued.has(address.id) &&
      dueAt(address, minutes, session[attemptsKey] || {}) <= Date.now());
    if (!due.length) return;
    if (!tabs.length) { await refreshTemporary(due); return; }
    const candidates = [];
    for (const tab of tabs) {
      if (reserved.has(tab.id)) continue;
      const unavailable = tab.discarded || tab.frozen || tab.status === 'loading';
      const state = unavailable ? null : await probe(tab.id);
      const selection = session[AddressNavigation.key(tab.id)];
      const original = state?.fields ? addresses.find(address => AddressIdentity.matchesPage(address, state.fields)) :
        addresses.find(address => address.id === selection?.id && address.region === DtekSites.forUrl(tab.url).id);
      const blocked = state ? !idle(state) : !unavailable;
      const draft = await AddressSetup.forPage(tab.id, tab.url);
      // A re-enabled copy may have no listener in an existing document.
      // Another live copy may own it instead. Neither page can serve this
      // copy, but neither should prevent a refresh in our own temporary tab.
      const detached = !draft && !unavailable && (!state || !state.owner && !state.busy && !state.editing);
      candidates.push({ tab, state, original, blocked: blocked || !!draft, detached, unavailable, ids: [] });
    }
    const rank = candidate => Number(candidate.unavailable) * 4 + Number(!!candidate.original) * 2 + Number(candidate.tab.active);
    const choose = list => list.filter(candidate => !candidate.blocked).sort((a, b) => rank(a) - rank(b) || a.ids.length - b.ids.length)[0];
    const temporary = [];
    const assign = (list, address) => {
      const target = choose(list);
      if (target) target.ids.push(address.id);
      else if (list.length && list.every(candidate => candidate.detached)) temporary.push(address);
    };
    // Reserve every exact address tab first, before borrowing any other page.
    const remaining = [];
    for (const address of due) {
      const exact = candidates.filter(candidate => candidate.original?.id === address.id);
      if (exact.length) assign(exact, address);
      else remaining.push(address);
    }
    const otherRegions = [];
    for (const address of remaining) {
      const sameRegion = candidates.filter(candidate => DtekSites.forUrl(candidate.tab.url).id === address.region);
      if (tabs.some(tab => DtekSites.forUrl(tab.url).id === address.region)) assign(sameRegion, address);
      else otherRegions.push(address);
    }
    for (const address of otherRegions) {
      assign(candidates, address);
    }
    for (const candidate of candidates) {
      if (!candidate.ids.length || !await preferences()) continue;
      const { tab } = candidate;
      const job = { version: 3, region: DtekSites.forUrl(tab.url).id, remaining: candidate.ids };
      await chrome.storage.session.set({ [key(tab.id)]: job });
      if (candidate.unavailable && !tab.discarded && !tab.frozen) continue;
      try { await refreshTab(tab, job); }
      catch (error) { console.warn('UA Shutdowns: automatic refresh stopped for a tab.', error); }
    }
    if (temporary.length && await preferences()) await refreshTemporary(temporary);
  }
  function run(resumeOnly = false) {
    if (inFlight) { if (resumeOnly) resumeRequested = true; return inFlight; }
    inFlight = work(resumeOnly).finally(async () => {
      inFlight = null;
      await configure();
      if (resumeRequested) { resumeRequested = false; void run(true).catch(() => {}); }
    });
    return inFlight;
  }
  async function resume(tabId) {
    if ((await chrome.storage.session.get(key(tabId)))[key(tabId)]) void run(true).catch(() => {});
  }
  async function openAddress(address, { preferAddress = false, viewOnly = false, viewScope = 'address', viewQueue = '' } = {}) {
    const session = await chrome.storage.session.get(null);
    for (const [name, job] of Object.entries(session)) {
      if (name.startsWith('automatic-refresh:') && job.remaining?.includes(address.id)) {
        const tabId = Number(name.split(':')[1]);
        claimed.add(tabId);
        await cancel(tabId);
      }
    }
    return AddressNavigation.navigate(address, { activate: true, preferAddress, viewOnly, viewScope, viewQueue });
  }
  async function updated(tabId, change) {
    if (change.url) {
      const job = (await chrome.storage.session.get(key(tabId)))[key(tabId)];
      if (!job?.loading || !validPage(change.url, job.region)) await cancel(tabId);
    }
    if (change.status === 'complete' || change.frozen === false) await resume(tabId);
  }
  return { alarmName, key, configure, run, resume, cancel, updated, activated, openAddress };
})();
