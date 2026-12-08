'use strict';

const AddressNavigation = {
  async open(address, { showAddresses = false } = {}) {
    const response = await chrome.runtime.sendMessage({ type: 'open-address', addressId: address.id, ...(showAddresses ? { showAddresses: true } : {}) });
    if (!response?.ok) throw new Error(response?.error || I18n.t('address_navigation_open_error'));
  },
  key: tabId => `address-for-tab:${tabId}`,
  async forTab(tabId, url, legacyAddressId = null, pageToken = null) {
    const region = DtekSites.forUrl(url);
    if (!region) return null;
    const key = this.key(tabId);
    let selection = (await chrome.storage.session.get(key))[key];
    const documentRead = typeof pageToken === 'string' && pageToken.length > 0;
    // An explicit selection belongs to its document, not to future reloads.
    // Pending navigation still has to deliver the requested address once.
    if (documentRead && selection && !selection.pending && selection.pageToken !== pageToken) {
      await this.forget(tabId);
      selection = null;
      legacyAddressId = null;
    }
    if (!selection && typeof legacyAddressId === 'string') {
      selection = { id: legacyAddressId, region: region.id };
      await chrome.storage.session.set({ [key]: selection });
    }
    const address = await AddressSettings.forPage(url, selection?.region === region.id ? selection.id : null);
    if (documentRead && address && !selection?.pending && selection?.pageToken !== pageToken) {
      await chrome.storage.session.set({ [key]: { id: address.id, region: region.id, pageToken } });
    }
    return address;
  },
  async takeOwnership(tabId, url, pageToken) {
    const key = this.key(tabId);
    const selection = (await chrome.storage.session.get(key))[key];
    if (!selection?.pending || selection.region !== DtekSites.forUrl(url)?.id ||
        selection.previousPageToken && selection.previousPageToken === pageToken) return false;
    const { pending, previousPageToken, ...saved } = selection;
    await chrome.storage.session.set({ [key]: { ...saved, pageToken } });
    return true;
  },
  async forget(tabId) {
    await chrome.storage.session.remove(this.key(tabId));
  },
  async pageMessage(tabId, message, timeout = 1500) {
    let timer;
    try {
      return await Promise.race([
        chrome.tabs.sendMessage(tabId, message, { frameId: 0 }),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), timeout); })
      ]);
    } finally { clearTimeout(timer); }
  },
  async navigate(address, { showAddresses = false, activate = false, preferAddress = false, viewOnly = false, viewScope = 'address', viewQueue = '' } = {}) {
    const region = DtekSites.get(address.region);
    if (!region) throw new Error(I18n.t('address_navigation_region_required_error'));
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    let tab = activeTab;
    const pageTokens = new Map();
    if (preferAddress) {
      const candidates = (await chrome.tabs.query({})).filter(item => item.id != null && DtekSites.forUrl(item.url));
      const inCurrentWindow = item => item.windowId === activeTab?.windowId;
      const sameRegion = candidates.filter(item => DtekSites.forUrl(item.url).id === region.id);
      const session = await chrome.storage.session.get(null);
      const exact = [];
      for (const candidate of sameRegion) {
        let page;
        if (viewScope !== 'region' && !candidate.discarded && !candidate.frozen) {
          try { page = await this.pageMessage(candidate.id, { type: 'read-address-page' }); }
          catch { /* A sleeping page can still have a remembered address. */ }
        }
        if (page?.pageToken) pageTokens.set(candidate.id, page.pageToken);
        const selection = session[this.key(candidate.id)];
        if (viewScope === 'region' || (page?.ok && page.fields ?
            AddressIdentity.matchesView(address, { ...page.fields, queue: page.queue }, viewScope, viewQueue) :
            selection?.id === address.id && selection.region === address.region)) exact.push(candidate);
      }
      const schedules = sameRegion.filter(item => new URL(item.url).pathname.startsWith('/ua/shutdowns'));
      tab = exact.find(inCurrentWindow) || exact[0] || schedules.find(inCurrentWindow) || schedules[0] || sameRegion.find(inCurrentWindow) || sameRegion[0] ||
        candidates.find(inCurrentWindow) || candidates[0];
    } else if (!DtekSites.forUrl(tab?.url)) {
      const candidates = (await chrome.tabs.query({})).filter(item => item.id != null && DtekSites.forUrl(item.url));
      const inCurrentWindow = item => item.windowId === activeTab?.windowId;
      const sameRegion = candidates.filter(item => DtekSites.forUrl(item.url).id === region.id);
      tab = sameRegion.find(inCurrentWindow) || sameRegion[0] || candidates.find(inCurrentWindow) || candidates[0];
    }
    const reuse = tab?.id != null && DtekSites.forUrl(tab.url);
    // Initialize state before loading DTEK, so the content script cannot read
    // a default address while a newly created tab's selection is still saving.
    const targetTab = reuse ? tab : await chrome.tabs.create({ url: 'about:blank', active: showAddresses || activate });
    const key = this.key(targetTab.id);
    const intent = viewOnly && viewScope !== 'address' ? { viewScope, ...(viewScope === 'queue' ? { viewQueue } : {}) } : {};
    let previous;
    let stored = false;
    try {
      previous = (await chrome.storage.session.get(key))[key];
      await chrome.storage.session.set({ [key]: { id: address.id, region: region.id, ...intent } });
      stored = true;
      const current = reuse ? new URL(tab.url) : null;
      const target = new URL(region.url);
      const sameDocument = current && current.origin === target.origin &&
        current.pathname === target.pathname && current.search === target.search;
      if (viewOnly && reuse && DtekSites.forUrl(tab.url)?.id === region.id &&
          current.pathname.startsWith('/ua/shutdowns')) {
        const pageToken = pageTokens.get(tab.id);
        if (pageToken) await chrome.storage.session.set({ [key]: { id: address.id, region: region.id, pageToken, ...intent } });
        // Activating a discarded tab restores its document automatically. Bind
        // the address first so the restored content script receives the intent.
        if (tab.discarded) await chrome.storage.session.set({ [key]: { id: address.id, region: region.id, pending: true, ...intent } });
        await chrome.tabs.update(targetTab.id, { active: true });
        await chrome.windows.update(targetTab.windowId, { focused: true });
        if (!tab.discarded) {
          const result = await this.pageMessage(targetTab.id, { type: 'view-address-page', address, viewScope, viewQueue }, 45000);
          if (!result?.ok) throw new Error(I18n.t('address_navigation_open_error'));
        }
        return targetTab.id;
      }
      let previousPageToken = null;
      if (sameDocument && !tab.discarded && !tab.frozen) {
        try {
          const response = await chrome.tabs.sendMessage(tab.id, { type: 'claim-address-page' }, { frameId: 0 });
          previousPageToken = response?.pageToken || null;
        } catch { /* The next document receives the intent from the worker. */ }
      }
      // One-shot intent stays inside extension storage. The old document cannot
      // consume an intent intended for the document loaded by this navigation.
      await chrome.storage.session.set({ [key]: {
        id: address.id, region: region.id, pending: true, previousPageToken, ...intent,
        ...(showAddresses ? { showAddresses: true } : {})
      } });
      if (activate) {
        await chrome.tabs.update(targetTab.id, { active: true });
        await chrome.windows.update(targetTab.windowId, { focused: true });
      }
      if (sameDocument) await chrome.tabs.reload(tab.id);
      else await chrome.tabs.update(targetTab.id, { url: region.url });
    } catch (error) {
      try {
        if (stored) {
          if (previous) await chrome.storage.session.set({ [key]: previous });
          else await this.forget(targetTab.id);
        }
        if (!reuse) await chrome.tabs.remove(targetTab.id);
      } catch (cleanupError) {
        console.warn('UA Shutdowns: failed navigation cleanup stopped.', cleanupError);
      }
      throw error;
    }
    return targetTab.id;
  }
};
