(function() {
  'use strict';

  let observer;
  let retryTimer;
  let revision = 0;
  let disposed = false;
  let autoClosePopups;
  let closeRequested = false;
  let reportedOpen = false;
  function stop() {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    observer = null;
    clearTimeout(retryTimer);
    retryTimer = null;
    document.removeEventListener('visibilitychange', onVisibility);
    // Chrome may already reject listener cleanup in an invalidated context.
    try { chrome.storage.onChanged.removeListener(onChanged); } catch {}
    try { chrome.runtime.onMessage?.removeListener(onMessage); } catch {}
  }
  function contextAvailable() {
    if (disposed) return false;
    if (chrome.runtime?.id) return true;
    stop();
    return false;
  }
  async function notify(type) {
    if (!contextAvailable()) return null;
    try {
      // sendMessage can throw synchronously, before returning a promise.
      return await chrome.runtime.sendMessage({ type });
    } catch (error) {
      if (!chrome.runtime?.id || error?.message?.includes('Extension context invalidated')) {
        stop();
        return null;
      }
      throw error;
    }
  }
  const openModals = () => [...document.querySelectorAll('.micromodal-slide')].filter(modal =>
    modal.classList.contains('is-open') || modal.getAttribute('aria-hidden') === 'false');
  function onMessage(message, _sender, respond) {
    if (!contextAvailable() || !['read-popup-state', 'close-site-popup'].includes(message?.type)) return;
    if (message.type === 'close-site-popup') {
      closeRequested = true;
      configure(autoClosePopups === true);
    }
    respond({ ok: true, open: openModals().length > 0 });
  }
  chrome.runtime.onMessage?.addListener(onMessage);

  function configure(enabled) {
    autoClosePopups = enabled;
    observer?.disconnect();
    observer = null;
    clearTimeout(retryTimer);
    retryTimer = null;
    if (!contextAvailable() || document.visibilityState !== 'visible') return;

    const attempted = new WeakMap();
    const detected = new WeakSet();
    function closePopups() {
      if (!contextAvailable() || document.visibilityState !== 'visible') return;
      let retry = false;
      const modals = document.querySelectorAll('.micromodal-slide');
      for (const modal of modals) {
        const open = modal.classList.contains('is-open') || modal.getAttribute('aria-hidden') === 'false';
        if (!open) {
          attempted.delete(modal);
          detected.delete(modal);
          continue;
        }
        if (!enabled && !closeRequested) {
          if (!detected.has(modal)) {
            detected.add(modal);
            notify('popup-detected').then(response => {
              if (!response?.ok) detected.delete(modal);
            }).catch(error => {
              detected.delete(modal);
              console.warn('UA Shutdowns: popup detection could not be saved.', error);
            });
          }
          continue;
        }
        // The modal can appear before its dismiss listener is installed. Retry
        // with a delay, without creating a loop from our own DOM mutations.
        if (Date.now() - (attempted.get(modal) ?? -Infinity) < 300) {
          retry = true;
          continue;
        }
        // Use DTEK's own dismiss handler so focus, backdrops and scrolling
        // are restored together. Never click confirmation or submit buttons.
        const close = modal.querySelector('.modal__close[data-micromodal-close]') ||
          modal.querySelector('.modal__overlay[data-micromodal-close]');
        if (close) {
          attempted.set(modal, Date.now());
          close.click();
          if (!modal.classList.contains('is-open') && modal.getAttribute('aria-hidden') !== 'false') {
            attempted.delete(modal);
          }
        }
        if (modal.classList.contains('is-open') || modal.getAttribute('aria-hidden') === 'false') retry = true;
      }
      if (disposed) return;
      const open = [...modals].some(modal => modal.classList.contains('is-open') || modal.getAttribute('aria-hidden') === 'false');
      if (!open) closeRequested = false;
      if (reportedOpen && !open) {
        void notify('popup-closed').catch(() => {});
      }
      reportedOpen = open;
      if (retry && !retryTimer) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          closePopups();
        }, 300);
      } else if (!retry) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    }

    observer = new MutationObserver(closePopups);
    observer.observe(document.documentElement, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['class', 'aria-hidden']
    });
    closePopups();
  }

  function onChanged(changes, area) {
    if (area !== 'local' || !Object.hasOwn(changes, 'autoClosePopups')) return;
    revision++;
    configure(changes.autoClosePopups.newValue === true);
  }

  chrome.storage.onChanged.addListener(onChanged);
  function onVisibility() {
    // Disconnect entirely in background tabs; scan immediately on returning.
    if (contextAvailable() && autoClosePopups !== undefined) configure(autoClosePopups);
  }
  document.addEventListener('visibilitychange', onVisibility);
  AddressSettings.loadPreferences().then(preferences => {
    if (revision === 0) configure(preferences.autoClosePopups);
  }).catch(error => {
    if (!contextAvailable() || error?.message?.includes('Extension context invalidated')) { stop(); return; }
    console.warn('UA Shutdowns: popup settings could not be loaded.', error);
  });

  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    stop();
  });
})();
