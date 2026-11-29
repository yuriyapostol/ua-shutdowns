'use strict';

const AutoRefresh = (() => {
  const alarmName = 'refresh-open-schedules';
  const key = tabId => `automatic-refresh:${tabId}`;
  const generations = new Map();
  let inFlight = null;
  let resumeRequested = false;
  let configuration = Promise.resolve();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const validPage = (url, region) => !!DtekSites.forUrl(url) &&
    (!region || DtekSites.forUrl(url).id === region) && new URL(url).pathname.startsWith('/ua/shutdowns');
  const dueAt = (address, minutes) => {
    const updated = DtekSchedule.lastUpdatedAt(address);
    return updated === null ? 0 : updated + minutes * 60000;
  };
  const idle = state => state?.owner && !state.busy && !state.editing;

  function control(tabId, type, details = {}) {
    try { void chrome.tabs.sendMessage(tabId, { type, ...details }, { frameId: 0 }).catch(() => {}); }
    catch { /* A closed or frozen page must not block other tabs. */ }
  }
  async function cancel(tabId) {
    generations.set(tabId, (generations.get(tabId) || 0) + 1);
    await chrome.storage.session.remove(key(tabId));
    control(tabId, 'stop-auto-refresh');
  }
  async function preferences() { return (await AddressSettings.loadPreferences()).autoRefreshMinutes; }
  function configure() {
    configuration = configuration.catch(() => {}).then(async () => {
      const minutes = await preferences();
      if (!minutes) {
        await chrome.alarms.clear(alarmName);
        const session = await chrome.storage.session.get(null);
        for (const name of Object.keys(session)) if (name.startsWith('automatic-refresh:')) await cancel(Number(name.split(':')[1]));
        return;
      }
      const addresses = (await AddressSettings.list()).filter(address => DtekSites.get(address.region));
      if (!addresses.length) { await chrome.alarms.clear(alarmName); return; }
      // Retry unavailable pages at most once a minute. Successful manual reads move
      // their address's deadline forward without delaying other addresses.
      const when = Math.max(Date.now() + 60000, Math.min(...addresses.map(address => dueAt(address, minutes))));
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
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 25000); })
      ]);
    } finally { clearTimeout(timer); }
  }
  async function probe(tabId) {
    try { return await timedMessage(tabId, { type: 'auto-refresh-state' }); }
    catch { return null; }
  }
  async function ready(tabId, region, current, previousToken) {
    const deadline = Date.now() + 25000;
    while (current() && Date.now() < deadline) {
      const tab = await chrome.tabs.get(tabId);
      if (!validPage(tab.url)) return null;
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
    const latestTab = await chrome.tabs.get(tab.id);
    if (latestTab.discarded) {
      if (!validPage(latestTab.url, job.region) || !await preferences() ||
          await AddressSetup.forPage(tab.id, latestTab.url)) return;
      // Reload an unloaded page without activating its tab or window. There is
      // no content script to message until Chrome has loaded a new document.
      job.loading = true;
      if (!await persist()) return;
      await chrome.tabs.reload(tab.id);
      if (!await ready(tab.id, job.region, current, null) || !current()) return;
      job.loading = false;
      job.waiting = false;
      job.reload = false;
      if (!await persist()) return;
    }
    let state = await probe(tab.id);
    let restoredAddress = null;
    if (!current() || job.waiting && state?.visible !== true || !idle(state) || await AddressSetup.forPage(tab.id, tab.url)) return;
    if (job.deferred) {
      const addresses = await AddressSettings.list();
      job.originalFields = state.fields;
      job.originalId = addresses.find(address => AddressIdentity.matchesPage(address, state.fields))?.id || null;
      job.previousSelection = (await chrome.storage.session.get(AddressNavigation.key(tab.id)))[AddressNavigation.key(tab.id)] || null;
      delete job.deferred;
      if (!await persist()) return;
    }
    const bind = async address => {
      if (!current()) return false;
      await chrome.storage.session.set({ [AddressNavigation.key(tab.id)]: { id: address.id, region: address.region } });
      return current();
    };
    const load = async (region, address, url = DtekSites.get(region).url) => {
      const latest = await chrome.tabs.get(tab.id);
      if (!validPage(latest.url, job.region) || !current() || !await preferences()) return false;
      state = await probe(tab.id);
      if (!idle(state) || await AddressSetup.forPage(tab.id, latest.url)) return false;
      job.region = region;
      job.loading = true;
      job.changed = true;
      if (!await persist() || address && !await bind(address)) return false;
      if (!current() || !idle(await probe(tab.id))) return false;
      if (validPage(latest.url, region)) await chrome.tabs.reload(tab.id);
      else await chrome.tabs.update(tab.id, { url });
      const loaded = await ready(tab.id, region, current, state.pageToken);
      if (!current()) return false;
      if (!idle(loaded)) { job.waiting = true; await persist(); return false; }
      state = loaded;
      job.loading = false;
      job.waiting = false;
      return persist();
    };
    try {
      while (current() && job.remaining.length) {
        const minutes = await preferences();
        if (!minutes) return;
        const saved = (await AddressSettings.list()).find(address => address.id === job.remaining[0]);
        if (!saved || !DtekSites.get(saved.region) || dueAt(saved, minutes) > Date.now()) {
          job.remaining.shift(); if (!await persist()) return; continue;
        }
        const latest = await chrome.tabs.get(tab.id);
        if (!validPage(latest.url, job.region)) { await cancel(tab.id); return; }
        state = await probe(tab.id);
        if (!idle(state) || await AddressSetup.forPage(tab.id, latest.url)) return;
        // Page data can be cached until the site is reloaded. Reload once per
        // visited region, and wait for the new document before using its form.
        if (job.reload || job.loading || !validPage(latest.url, saved.region)) {
          if (!await load(saved.region, saved)) return;
          job.reload = false;
          if (!await persist()) return;
          // The new document may already have loaded this address's graph.
          const fresh = (await AddressSettings.list()).find(address => address.id === saved.id);
          if (!fresh || dueAt(fresh, minutes) > Date.now()) {
            job.remaining.shift(); if (!await persist()) return; continue;
          }
        }
        control(tab.id, 'stop-auto-refresh');
        if (!await bind(saved)) return;
        job.changed = true;
        if (!await persist()) return;
        const result = await timedMessage(tab.id, { type: 'auto-refresh-address', address: saved, pageToken: state.pageToken });
        if (!current()) return;
        if (!result?.ok) {
          control(tab.id, 'stop-auto-refresh');
          const after = await probe(tab.id);
          if (after?.visible !== true) { job.waiting = true; await persist(); return; }
        }
        job.waiting = false;
        job.remaining.shift();
        if (!await persist()) return;
      }
      if (!current() || !await preferences()) return;
      // Restore the user's original page, including its region, after all work
      // assigned to this tab. This step does not save a graph as another address.
      if (job.changed && job.originalFields) {
        const original = job.originalId && (await AddressSettings.list()).find(address => address.id === job.originalId);
        const originalRegion = job.originalFields.region;
        const latest = await chrome.tabs.get(tab.id);
        if (!validPage(latest.url, originalRegion)) {
          if (!await load(originalRegion, original || null, job.originalUrl || DtekSites.get(originalRegion).url)) return;
        }
        state = await probe(tab.id);
        if (!idle(state)) return;
        if (!AddressIdentity.matchesPage(job.originalFields, state.fields)) {
          const restored = await timedMessage(tab.id, { type: 'auto-refresh-address', address: job.originalFields,
            pageToken: state.pageToken, restore: true });
          if (!current()) return;
          if (!restored?.ok) { job.waiting = true; await persist(); return; }
        }
        const selectionKey = AddressNavigation.key(tab.id);
        if (original) {
          if (!await bind(original)) return;
          restoredAddress = original;
        } else if (job.previousSelection) await chrome.storage.session.set({ [selectionKey]: job.previousSelection });
        else await chrome.storage.session.remove(selectionKey);
      }
      if (current()) await chrome.storage.session.remove(key(tab.id));
    } finally { control(tab.id, 'end-auto-refresh', restoredAddress ? { address: restoredAddress, pageToken: state.pageToken } : {}); }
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
      const tab = tabs.find(tab => tab.id === tabId);
      if (job.version !== 2 || !tab || !validPage(tab.url, job.region) && !(job.loading && validPage(tab.pendingUrl, job.region))) { await cancel(tabId); continue; }
      reserved.add(tabId);
      job.remaining.forEach(id => queued.add(id));
      try { if (validPage(tab.url, job.region)) await refreshTab(tab, job); }
      catch (error) { console.warn('UA Shutdowns: automatic refresh stopped for a tab.', error); }
    }
    if (resumeOnly) return;
    const due = addresses.filter(address => DtekSites.get(address.region) && !queued.has(address.id) && dueAt(address, minutes) <= Date.now());
    if (!due.length) return;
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
      candidates.push({ tab, state, original, blocked: blocked || !!draft, unavailable, ids: [] });
    }
    const rank = candidate => Number(candidate.unavailable) * 4 + Number(!!candidate.original) * 2 + Number(candidate.tab.active);
    const choose = list => list.filter(candidate => !candidate.blocked).sort((a, b) => rank(a) - rank(b) || a.ids.length - b.ids.length)[0];
    // Reserve every exact address tab first, before borrowing any other page.
    const remaining = [];
    for (const address of due) {
      const exact = candidates.filter(candidate => candidate.original?.id === address.id);
      if (exact.length) { const target = choose(exact); if (target) target.ids.push(address.id); }
      else remaining.push(address);
    }
    const otherRegions = [];
    for (const address of remaining) {
      const sameRegion = candidates.filter(candidate => DtekSites.forUrl(candidate.tab.url).id === address.region);
      if (tabs.some(tab => DtekSites.forUrl(tab.url).id === address.region)) { const target = choose(sameRegion); if (target) target.ids.push(address.id); }
      else otherRegions.push(address);
    }
    for (const address of otherRegions) {
      const target = choose(candidates);
      if (target) target.ids.push(address.id);
    }
    for (const candidate of candidates) {
      if (!candidate.ids.length || !await preferences()) continue;
      const { tab, state, original } = candidate;
      const job = { version: 2, region: DtekSites.forUrl(tab.url).id, originalUrl: tab.url, originalFields: state?.fields || null,
        originalId: original?.id || null, previousSelection: session[AddressNavigation.key(tab.id)] || null,
        remaining: candidate.ids, reload: true, changed: false,
        deferred: !!candidate.unavailable, waiting: !!(tab.discarded || tab.frozen) };
      await chrome.storage.session.set({ [key(tab.id)]: job });
      if (candidate.unavailable && !tab.discarded) continue;
      try { await refreshTab(tab, job); }
      catch (error) { console.warn('UA Shutdowns: automatic refresh stopped for a tab.', error); }
    }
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
  async function updated(tabId, change) {
    if (change.url) {
      const job = (await chrome.storage.session.get(key(tabId)))[key(tabId)];
      if (!job?.loading || !validPage(change.url, job.region)) await cancel(tabId);
    }
    if (change.status === 'complete') await resume(tabId);
  }
  return { alarmName, key, configure, run, resume, cancel, updated };
})();
