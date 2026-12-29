'use strict';

importScripts('i18n-catalogs.js', 'i18n.js', 'dtek-sites.js', 'dtek-schedule.js', 'address-identity.js', 'address-settings.js', 'address-navigation.js', 'address-setup.js', 'auto-refresh.js');

// Serialize detections from multiple modals/tabs, including while openPopup waits.
let offerQueue = Promise.resolve();
let navigationQueue = Promise.resolve();
let statusQueue = Promise.resolve();

async function offerPopupClosing(sender) {
  // Recheck at handling time in case the user switched tabs after detection.
  const tab = await chrome.tabs.get(sender.tab.id);
  const window = await chrome.windows.get(tab.windowId);
  if (!tab.active || !window.focused) return;
  await AddressSettings.recordPopupDetection();
  // An already open extension shows the offer on its current screen.
  try {
    const response = await chrome.runtime.sendMessage?.({ type: 'refresh-popup-notice' });
    if (response?.ok) return;
  } catch { /* No extension popup is open. */ }
  if (!await AddressSettings.shouldOfferPopupClosing()) return;
  const { popupOfferAutoOpened } = await chrome.storage.local.get('popupOfferAutoOpened');
  if (popupOfferAutoOpened === true) return;

  // A background tab must not interrupt a different page or browser window.
  const currentTab = await chrome.tabs.get(sender.tab.id);
  const currentWindow = await chrome.windows.get(currentTab.windowId);
  if (!currentTab.active || !currentWindow.focused) return;
  await chrome.action.openPopup({ windowId: currentTab.windowId });
  await chrome.storage.local.set({ popupOfferAutoOpened: true });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'restore-address-page' && sender.url === chrome.runtime.getURL('popup.html')) {
    navigationQueue = navigationQueue.then(async () => {
      const tab = await chrome.tabs.get(message.tabId);
      const region = DtekSites.forUrl(tab.url);
      if (!region || region.id !== message.fields?.region || !new URL(tab.url).pathname.startsWith('/ua/shutdowns')) {
        sendResponse({ ok: false }); return;
      }
      let page;
      try { page = await AddressNavigation.pageMessage(tab.id, { type: 'read-address-page' }); }
      catch { /* An extension update can leave the old document disconnected. */ }
      if (page?.ok) { sendResponse({ ok: true, page }); return; }
      let editing;
      if (message.editingId) {
        const address = (await AddressSettings.list()).find(item => item.id === message.editingId);
        if (!address || address.revision !== message.editingRevision) { sendResponse({ ok: false }); return; }
        editing = { editingId: address.id, editingRevision: address.revision };
      }
      await AutoRefresh.cancel(tab.id);
      await AddressSetup.write(message.fields, tab.id, editing);
      await chrome.tabs.reload(tab.id);
      sendResponse({ ok: true, reloading: true });
    }).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (['capture-new-address', 'capture-saved-address'].includes(message?.type) && sender.url === chrome.runtime.getURL('popup.html')) {
    navigationQueue = navigationQueue.then(async () => {
      await I18n.init();
      const address = (await AddressSettings.list()).find(item => item.id === message.addressId);
      if (!address) throw new Error(I18n.t('address_save_already_deleted_error'));
      if (Number.isInteger(message.tabId)) await AutoRefresh.cancel(message.tabId);
      const captured = Number.isInteger(message.tabId) && typeof message.pageToken === 'string' &&
        await AddressSetup.capture(address, message.tabId, message.pageToken);
      sendResponse({ ok: true, captured });
    }).catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === 'open-address-setup' && sender.url === chrome.runtime.getURL('popup.html')) {
    navigationQueue = navigationQueue.then(async () => {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (active?.id != null) await AutoRefresh.cancel(active.id);
      let editing;
      if (message.editingId) {
        await I18n.init();
        const address = (await AddressSettings.list()).find(item => item.id === message.editingId);
        if (!address || address.revision !== message.editingRevision) throw new Error(I18n.t('address_edit_conflict'));
        editing = { editingId: address.id, editingRevision: address.revision };
      }
      const tabId = await AddressSetup.open(message.fields, editing);
      sendResponse({ ok: true, tabId });
    }).catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === 'view-address' && sender.url === chrome.runtime.getURL('popup.html')) {
    const preparation = navigationQueue.then(async () => {
      await I18n.init();
      const address = (await AddressSettings.list()).find(item => item.id === message.addressId);
      if (!address) throw new Error(I18n.t('address_save_already_deleted_error'));
      const viewScope = message.viewScope ?? 'address';
      const viewQueue = message.viewQueue ?? address.queue;
      if (!['address', 'region', 'city', 'queue'].includes(viewScope) ||
          viewScope === 'queue' && (typeof viewQueue !== 'string' || !viewQueue.trim() || !ScheduleStorage.validQueue(viewQueue))) {
        throw new Error(I18n.t('address_navigation_open_error'));
      }
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (active?.id != null) await AutoRefresh.cancel(active.id);
      await AddressSetup.clear();
      return { address, viewScope, viewQueue };
    });
    // Let content scripts finish prior work and report missing fields while the
    // viewing operation waits for its requested target, outside this queue.
    navigationQueue = preparation.then(() => {}, () => {});
    preparation.then(async ({ address, viewScope, viewQueue }) => {
      await AutoRefresh.openAddress(address, { preferAddress: true, viewOnly: true, viewScope, viewQueue });
      sendResponse({ ok: true });
    }).catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (['open-address', 'open-auto-refresh-address'].includes(message?.type) && sender.url === chrome.runtime.getURL('popup.html')) {
    navigationQueue = navigationQueue.then(async () => {
      await I18n.init();
      const address = (await AddressSettings.list()).find(item => item.id === message.addressId);
      if (!address) throw new Error(I18n.t('address_save_already_deleted_error'));
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (active?.id != null) await AutoRefresh.cancel(active.id);
      await AddressSetup.clear();
      if (message.type === 'open-auto-refresh-address') {
        const tabId = await AutoRefresh.openAddress(address);
        if (message.type === 'open-auto-refresh-address') {
          try {
            const tab = await chrome.tabs.get(tabId);
            const window = await chrome.windows.get(tab.windowId);
            if (tab.active && window.focused) await chrome.action.openPopup({ windowId: tab.windowId });
          } catch (error) {
            // Popup failure must not interrupt the schedule loading in the tab.
            console.warn('UA Shutdowns: refresh popup could not be opened.', error);
          }
        }
      } else await AddressNavigation.navigate(address, { showAddresses: message.showAddresses === true });
      sendResponse({ ok: true });
    }).catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (sender.frameId !== 0 || !sender.tab || !DtekSites.forUrl(sender.url) ||
      !new URL(sender.url).pathname.startsWith('/ua/shutdowns')) return;

  if (message?.type === 'dtek-schedule-status') {
    statusQueue = statusQueue.then(async () => {
      const { status, observedAt } = message;
      if (!['emergency', 'regular'].includes(status) || !Number.isFinite(observedAt)) {
        sendResponse({ ok: false }); return;
      }
      const key = DtekSchedule.statusKey(DtekSites.forUrl(sender.url).id);
      const previous = (await chrome.storage.local.get(key))[key];
      if (!previous || observedAt >= previous.observedAt) {
        await chrome.storage.local.set({ [key]: { status, observedAt } });
      }
      sendResponse({ ok: true });
    }).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'resume-auto-refresh' || message?.type === 'cancel-auto-refresh') {
    const operation = message.type === 'resume-auto-refresh' ? AutoRefresh.resume(sender.tab.id) : AutoRefresh.cancel(sender.tab.id);
    operation.then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'address-schedule-ready') {
    navigationQueue = navigationQueue.then(async () => {
      const key = AddressNavigation.key(sender.tab.id);
      const selection = (await chrome.storage.session.get(key))[key];
      if (!selection?.showAddresses || selection.id !== message.addressId ||
          selection.region !== DtekSites.forUrl(sender.url)?.id) { sendResponse({ ok: false }); return; }
      const { showAddresses, ...saved } = selection;
      await chrome.storage.session.set({ [key]: saved });
      const tab = await chrome.tabs.get(sender.tab.id);
      const window = await chrome.windows.get(tab.windowId);
      if (tab.active && window.focused) {
        await chrome.storage.session.set({ addressListAfterAdd: tab.id });
        await chrome.action.openPopup({ windowId: tab.windowId });
      }
      sendResponse({ ok: true });
    }).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'address-refresh-state') {
    navigationQueue = navigationQueue.then(async () => {
      const key = `address-loading:${sender.tab.id}`;
      const session = await chrome.storage.session.get(null);
      if (message.loading === true) {
        const selection = session[AddressNavigation.key(sender.tab.id)];
        if (!selection || selection.id !== message.addressId || selection.pageToken !== message.pageToken ||
            typeof message.refreshToken !== 'string') { sendResponse({ ok: false }); return; }
        await chrome.storage.session.set({ [key]: { id: message.addressId, refreshToken: message.refreshToken } });
      } else if (message.loading === false && session[key]?.refreshToken === message.refreshToken) {
        await chrome.storage.session.remove(key);
      }
      sendResponse({ ok: true });
    }).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'address-setup-ready') {
    navigationQueue = navigationQueue.then(() => AddressSetup.ready(sender))
      .then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'page-owner-alive') {
    sendResponse({ ok: true });
    return;
  }

  if (message?.type === 'get-page-address') {
    navigationQueue = navigationQueue.then(async () => {
      await I18n.init();
      const draft = await AddressSetup.forPage(sender.tab.id, sender.url);
      if (draft) { sendResponse({ ok: true, draft: draft.fields, takeOwnership: draft.reopen === true }); return; }
      const address = await AddressNavigation.forTab(sender.tab.id, sender.url, message.legacyAddressId, message.pageToken);
      const takeOwnership = !!address && await AddressNavigation.takeOwnership(sender.tab.id, sender.url, message.pageToken);
      const key = AddressNavigation.key(sender.tab.id);
      const session = await chrome.storage.session.get([key, AutoRefresh.key(sender.tab.id)]);
      const selection = session[key];
      const automatic = !!address && session[AutoRefresh.key(sender.tab.id)]?.remaining?.[0] === address.id;
      sendResponse({ ok: true, address, takeOwnership, automatic, showAddresses: selection?.showAddresses === true,
        ...(selection?.viewScope ? { viewScope: selection.viewScope, viewQueue: selection.viewQueue || '' } : {}) });
    }).catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === 'address-selection-result') {
    navigationQueue = navigationQueue.then(async () => {
      if (message.fields) {
        const ok = await AddressSetup.saveLookupResult(sender.tab.id, sender.url, message.fields, message.missingField ?? null);
        sendResponse({ ok }); return;
      }
      const address = await AddressNavigation.forTab(sender.tab.id, sender.url);
      if (!address || address.id !== message.address?.id) { sendResponse({ ok: false }); return; }
      const ok = await AddressSettings.saveLookupResult(message.address, message.missingField ?? null);
      sendResponse({ ok });
    }).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === 'save-address-queue') {
    navigationQueue = navigationQueue.then(async () => {
      await I18n.init();
      const address = await AddressNavigation.forTab(sender.tab.id, sender.url);
      if (!address || address.id !== message.address?.id) throw new Error(I18n.t('address_navigation_tab_changed_error'));
      await AddressSettings.saveQueue(message.address, message.queue, message.schedule, message.schedules);
      sendResponse({ ok: true });
    }).catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === 'popup-closed') {
    void chrome.runtime.sendMessage?.({ type: 'refresh-popup-notice' })?.catch(() => {});
    sendResponse({ ok: true });
    return;
  }
  if (message?.type !== 'popup-detected') return;

  offerQueue = offerQueue.then(() => offerPopupClosing(sender)).then(() => {
    sendResponse({ ok: true });
  }).catch(error => {
    // Keep the pending offer available when Chrome cannot open the popup.
    console.warn('UA Shutdowns: popup offer could not be opened.', error);
    sendResponse({ ok: false });
  });
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
  void chrome.storage.session.remove(`address-loading:${tabId}`).catch(() => {});
  void AutoRefresh.cancel(tabId).catch(() => {});
  AddressNavigation.forget(tabId).catch(error => {
    console.warn('UA Shutdowns: closed tab state could not be removed.', error);
  });
});

if (chrome.alarms) {
  chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === AutoRefresh.alarmName) void AutoRefresh.run().catch(error => console.warn('UA Shutdowns: automatic refresh failed.', error));
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.autoRefreshMinutes || changes.scheduleData || changes.addressLookupResults)) void AutoRefresh.configure().catch(() => {});
    const tabId = area === 'session' && changes[AddressSetup.key]?.newValue?.tabId;
    if (Number.isInteger(tabId)) void AutoRefresh.cancel(tabId).catch(() => {});
  });
  chrome.runtime.onStartup.addListener(() => { void AutoRefresh.configure().catch(() => {}); });
  chrome.runtime.onInstalled.addListener(() => { void AutoRefresh.configure().catch(() => {}); });
  chrome.tabs.onActivated.addListener(({ tabId }) => { void AutoRefresh.activated(tabId).catch(() => {}); });
  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (change.status === 'loading' || change.url && !DtekSites.forUrl(change.url)) {
      void chrome.storage.session.remove(`address-loading:${tabId}`).catch(() => {});
    }
    void AutoRefresh.updated(tabId, change).catch(() => {});
  });
  void AutoRefresh.configure().catch(() => {});
}
