'use strict';

const PopupNotices = {
  create({ isBusy, setBusy, status }) {
    const { byId } = PopupDom;
    let popupNoticeOpen = false;
    let popupNoticeRead = 0;
    function placePopupNotice() {
      const notice = byId('popup-notice');
      const home = !byId('home-view').hidden;
      const parent = home ? byId('home-view') : document.querySelector?.('main');
      const before = home ? byId('address-list') : byId('home-view');
      parent?.insertBefore(notice, before);
      notice.hidden = !popupNoticeOpen || !byId('popup-offer-view').hidden;
    }
    async function refreshPopupNotice() {
      const read = ++popupNoticeRead;
      let open = false;
      let offerAllowed = false;
      try {
        offerAllowed = await AddressSettings.canOfferPopupClosing();
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.id != null && DtekSites.forUrl(tab.url)) {
          const state = await chrome.tabs.sendMessage(tab.id, { type: 'read-popup-state' }, { frameId: 0 });
          open = state?.ok === true && state.open === true;
        }
      } catch { /* The page may still be loading. */ }
      if (read !== popupNoticeRead) return;
      popupNoticeOpen = open;
      byId('popup-notice-auto-close-option').hidden = !offerAllowed;
      placePopupNotice();
    }
    chrome.runtime.onMessage?.addListener((message, _sender, respond) => {
      if (message?.type !== 'refresh-popup-notice') return;
      respond({ ok: true });
      void refreshPopupNotice();
    });
    byId('popup-notice-auto-close').addEventListener('change', async event => {
      if (isBusy()) return;
      const checked = event.target.checked;
      setBusy(true);
      try {
        await AddressSettings.savePreferences({ autoClosePopups: checked });
        byId('auto-close-popups').checked = checked;
        await refreshPopupNotice();
      } catch {
        event.target.checked = !checked;
        status(I18n.t('settings_save_error'), true);
      } finally { setBusy(false); }
    });
    byId('close-site-popup').addEventListener('click', async () => {
      if (isBusy()) return;
      setBusy(true);
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const result = await chrome.tabs.sendMessage(tab.id, { type: 'close-site-popup' }, { frameId: 0 });
        if (!result?.ok) throw new Error();
        await refreshPopupNotice();
      } catch { status(I18n.t('popup_notice_close_error'), true); }
      finally { setBusy(false); }
    });

    return { place: placePopupNotice, refresh: refreshPopupNotice };
  }
};
