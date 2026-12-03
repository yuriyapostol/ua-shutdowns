'use strict';

// Incomplete additions live only for this browser session, separately from
// saved addresses and their history. Editing an existing address never uses it.
const AddressSetup = {
  key: 'address-add-draft',
  fields(value) {
    const fields = {};
    for (const key of ['region', 'city', 'street', 'house']) {
      if (typeof value?.[key] !== 'string' || value[key].length > 300) throw new Error('Invalid address draft');
      fields[key] = value[key];
    }
    if (fields.region && !DtekSites.get(fields.region)) throw new Error('Invalid address region');
    return fields;
  },
  async read() { return (await chrome.storage.session.get(this.key))[this.key] || null; },
  async clear() { await chrome.storage.session.remove(this.key); },
  async saveLookupResult(tabId, url, fields, field) {
    if (field !== null && !['city', 'street', 'house'].includes(field)) return false;
    const draft = await this.forPage(tabId, url);
    if (!draft || !['region', 'city', 'street', 'house'].every(key => draft.fields[key] === fields?.[key])) return false;
    const { lookupIssue, ...saved } = draft;
    if (field) saved.lookupIssue = { field, fields: draft.fields };
    if (JSON.stringify(saved) !== JSON.stringify(draft)) await chrome.storage.session.set({ [this.key]: saved });
    return true;
  },
  async write(value, tabId) {
    const fields = this.fields(value);
    const previous = await this.read();
    const sameRegion = previous?.fields.region === fields.region;
    const draft = { fields, resume: true,
      tabId: tabId ?? (sameRegion ? previous?.tabId ?? null : null),
      reopen: sameRegion && previous?.reopen === true };
    if (previous?.lookupIssue && ['region', 'city', 'street', 'house'].every(key => previous.fields[key] === fields[key])) {
      draft.lookupIssue = previous.lookupIssue;
    }
    await chrome.storage.session.set({ [this.key]: draft });
    return draft;
  },
  async forPage(tabId, url) {
    const draft = await this.read();
    return draft?.tabId === tabId && draft.fields.region === DtekSites.forUrl(url)?.id ? draft : null;
  },
  async open(value) {
    const fields = this.fields(value);
    const region = DtekSites.get(fields.region);
    if (!region) throw new Error('Invalid address region');
    const [current] = await chrome.tabs.query({ active: true, currentWindow: true });
    const reuse = current?.id != null && !!DtekSites.forUrl(current.url);
    const previous = await this.read();
    const tab = reuse ? current : await chrome.tabs.create({ url: 'about:blank' });
    try {
      await chrome.storage.session.set({ [this.key]: { fields, tabId: tab.id, resume: true, reopen: true } });
      const samePage = reuse && DtekSites.forUrl(current.url)?.id === region.id &&
        new URL(current.url).pathname.startsWith('/ua/shutdowns');
      if (samePage) await chrome.tabs.reload(tab.id);
      else await chrome.tabs.update(tab.id, { url: region.url });
      return tab.id;
    } catch (error) {
      if (previous) await chrome.storage.session.set({ [this.key]: previous });
      else await this.clear();
      if (!reuse) await chrome.tabs.remove(tab.id);
      throw error;
    }
  },
  async capture(address, tabId, pageToken) {
    const key = AddressNavigation.key(tabId);
    const previous = (await chrome.storage.session.get(key))[key];
    const restore = async () => {
      if (previous) await chrome.storage.session.set({ [key]: previous });
      else await chrome.storage.session.remove(key);
    };
    await chrome.storage.session.set({ [key]: { id: address.id, region: address.region } });
    let result;
    try {
      result = await chrome.tabs.sendMessage(tabId, {
        type: 'capture-address-schedule', address, pageToken
      }, { frameId: 0 });
    } catch {
      await restore();
      return false;
    }
    if (!result?.ok) { await restore(); return false; }
    // Once attached, keep the selection even if a storage write fails: the
    // page watcher can retry later without selecting the address again.
    await AddressSettings.saveQueue(address, result.queue, result.schedule, result.schedules);
    await this.clear();
    return true;
  },
  async ready(sender) {
    const draft = await this.forPage(sender.tab.id, sender.url);
    if (!draft?.reopen) return;
    await chrome.storage.session.set({ [this.key]: { ...draft, reopen: false } });
    const tab = await chrome.tabs.get(sender.tab.id);
    const window = await chrome.windows.get(tab.windowId);
    if (tab.active && window.focused) await chrome.action.openPopup({ windowId: tab.windowId });
  }
};
