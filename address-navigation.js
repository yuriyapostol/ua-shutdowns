'use strict';

const AddressNavigation = {
  async open(address, { showAddresses = false } = {}) {
    const response = await chrome.runtime.sendMessage({ type: 'open-address', addressId: address.id, ...(showAddresses ? { showAddresses: true } : {}) });
    if (!response?.ok) throw new Error(response?.error || I18n.t('address_navigation_open_error'));
  },
  key: tabId => `address-for-tab:${tabId}`,
  async forTab(tabId, url, legacyAddressId = null) {
    const region = DtekSites.forUrl(url);
    if (!region) return null;
    const key = this.key(tabId);
    let selection = (await chrome.storage.session.get(key))[key];
    if (!selection && typeof legacyAddressId === 'string') {
      selection = { id: legacyAddressId, region: region.id };
      await chrome.storage.session.set({ [key]: selection });
    }
    return AddressSettings.forPage(url, selection?.region === region.id ? selection.id : null);
  },
  async takeOwnership(tabId, url, pageToken) {
    const key = this.key(tabId);
    const selection = (await chrome.storage.session.get(key))[key];
    if (!selection?.pending || selection.region !== DtekSites.forUrl(url)?.id ||
        selection.previousPageToken && selection.previousPageToken === pageToken) return false;
    const { pending, previousPageToken, ...saved } = selection;
    await chrome.storage.session.set({ [key]: saved });
    return true;
  },
  async forget(tabId) {
    await chrome.storage.session.remove(this.key(tabId));
  },
  async navigate(address, { showAddresses = false } = {}) {
    const region = DtekSites.get(address.region);
    if (!region) throw new Error(I18n.t('address_navigation_region_required_error'));
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    let tab = activeTab;
    if (!DtekSites.forUrl(tab?.url)) {
      const candidates = (await chrome.tabs.query({})).filter(item => item.id != null && DtekSites.forUrl(item.url));
      const inCurrentWindow = item => item.windowId === activeTab?.windowId;
      const sameRegion = candidates.filter(item => DtekSites.forUrl(item.url).id === region.id);
      tab = sameRegion.find(inCurrentWindow) || sameRegion[0] || candidates.find(inCurrentWindow) || candidates[0];
    }
    const reuse = tab?.id != null && DtekSites.forUrl(tab.url);
    // Initialize state before loading DTEK, so the content script cannot read
    // a default address while a newly created tab's selection is still saving.
    const targetTab = reuse ? tab : await chrome.tabs.create({ url: 'about:blank', active: showAddresses });
    const key = this.key(targetTab.id);
    let previous;
    let stored = false;
    try {
      previous = (await chrome.storage.session.get(key))[key];
      await chrome.storage.session.set({ [key]: { id: address.id, region: region.id } });
      stored = true;
      const current = reuse ? new URL(tab.url) : null;
      const target = new URL(region.url);
      const sameDocument = current && current.origin === target.origin &&
        current.pathname === target.pathname && current.search === target.search;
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
        id: address.id, region: region.id, pending: true, previousPageToken,
        ...(showAddresses ? { showAddresses: true } : {})
      } });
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
  }
};
