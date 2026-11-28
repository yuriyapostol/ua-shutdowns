'use strict';

// Coordination is deliberately limited to cooperating copies on this document.
// Only extension IDs/tokens are exposed to the page, never saved addresses.
class PageOwnership {
  constructor(onLost) {
    this.id = chrome.runtime.id;
    this.token = crypto.randomUUID();
    this.onLost = onLost;
    const url = new URL(location.href);
    this.key = 'ua-shutdowns:owner:' + url.pathname + url.search;
    this.current = null;
    document.addEventListener('ua-shutdowns-owner-changed', event => {
      if (typeof event.detail !== 'string') return;
      this.current = event.detail;
      if (!this.owns()) this.onLost();
    });
    // Discover a live owner even when the website blocks sessionStorage.
    document.addEventListener('ua-shutdowns-owner-query', () => {
      if (this.owns()) this.announce();
    });
    document.addEventListener('ua-shutdowns-owner-probe', async event => {
      let request;
      try { request = JSON.parse(event.detail); } catch { return; }
      if (request?.id !== this.id || (request.token && request.token !== this.token)) return;
      try {
        // A surviving DOM listener is insufficient: disabled/reloaded extensions
        // can leave an invalidated content script in an already open tab.
        if (!chrome.runtime?.id) return;
        const response = await chrome.runtime.sendMessage({ type: 'page-owner-alive' });
        if (response?.ok) document.dispatchEvent(new CustomEvent('ua-shutdowns-owner-alive', {
          detail: JSON.stringify({ request: request.request, id: this.id })
        }));
      } catch { /* An unavailable copy must not block a new owner. */ }
    });
    document.dispatchEvent(new Event('ua-shutdowns-owner-query'));
    if (this.preferred() === this.id) this.claim();
  }

  read() {
    if (this.current) return this.current;
    try { return sessionStorage.getItem(this.key); }
    catch { return null; }
  }
  owns() {
    return !!chrome.runtime?.id && this.read() === JSON.stringify({ id: this.id, token: this.token });
  }
  preferred() {
    const value = this.read();
    try { return JSON.parse(value)?.id; }
    catch { return value; } // Accept the previous ID-only session record.
  }
  announce() {
    document.dispatchEvent(new CustomEvent('ua-shutdowns-owner-changed', { detail: this.current }));
  }
  claim() {
    if (!chrome.runtime?.id) return false;
    // No await between claiming, remembering and notifying other copies.
    // Coordination writes no DOM attributes/nodes and never changes the URL.
    this.current = JSON.stringify({ id: this.id, token: this.token });
    try { sessionStorage.setItem(this.key, this.current); }
    catch { /* Live copies can still coordinate using their in-memory record. */ }
    this.announce();
    return true;
  }
  probe(owner) {
    return new Promise(resolve => {
      const request = crypto.randomUUID();
      const finish = alive => {
        clearTimeout(timer);
        document.removeEventListener('ua-shutdowns-owner-alive', onAlive);
        resolve(alive);
      };
      const onAlive = event => {
        let response;
        try { response = JSON.parse(event.detail); } catch { return; }
        if (response?.request === request && response.id === owner.id) finish(true);
      };
      const timer = setTimeout(() => finish(false), 600);
      document.addEventListener('ua-shutdowns-owner-alive', onAlive);
      document.dispatchEvent(new CustomEvent('ua-shutdowns-owner-probe', {
        detail: JSON.stringify({ ...owner, request })
      }));
    });
  }
  async acquire(signal) {
    if (signal?.aborted) return false;
    if (this.owns()) return true;
    const previous = this.read();
    let owner;
    try { owner = JSON.parse(previous); } catch { /* Ignore a malformed site marker. */ }
    const preferred = this.preferred();
    if (owner?.id) {
      if (await this.probe(owner)) return false;
    } else if (preferred && preferred !== this.id) {
      if (await this.probe({ id: preferred })) return false;
    }
    // Another copy may have claimed while our availability check was pending.
    if (signal?.aborted) return false;
    if (this.read() !== previous) return this.owns();
    return this.claim();
  }
}
