(function() {
  'use strict';

  const marker = Symbol.for('ua-shutdowns-list-status-bridge');
  if (globalThis[marker]) return;
  globalThis[marker] = true;

  // Runs in the site's world. Share only public suggestion lists and their
  // loading state; requests from the isolated content script contain no address.
  const wrapped = new WeakSet();
  let house = null;
  let activeRequest = null;
  const context = () => ['city', 'street'].map(id => document.getElementById(id)?.value || '').join('\n');
  function install(site) {
    if (typeof site.autocomplete === 'function' && !wrapped.has(site.autocomplete)) {
      const original = site.autocomplete;
      const wrapper = function(input, values, ...rest) {
        if (input?.id === 'house_num' && Array.isArray(values)) {
          house = values.every(value => typeof value === 'string') ?
            { state: 'ready', values, context: activeRequest ?? context() } :
            { state: 'error', context: activeRequest ?? context() };
        }
        return original.call(this, input, values, ...rest);
      };
      wrapped.add(wrapper);
      site.autocomplete = wrapper;
    }
    if (typeof site.ajax?.send === 'function' && !wrapped.has(site.ajax.send)) {
      const original = site.ajax.send;
      const wrapper = function(success, failure) {
        if (this.obj?.method !== 'getHomeNum') return original.call(this, success, failure);
        const requested = context();
        house = { state: 'loading', context: requested };
        return original.call(this, function(...args) {
          const previous = activeRequest;
          activeRequest = requested;
          try { return success?.apply(this, args); }
          finally { activeRequest = previous; }
        }, function(...args) {
          house = { state: 'error', context: requested };
          return failure?.apply(this, args);
        });
      };
      wrapped.add(wrapper);
      site.ajax.send = wrapper;
    }
  }
  document.addEventListener('ua-shutdowns-list-query', event => {
    let request;
    try { request = JSON.parse(event.detail); } catch { return; }
    if (typeof request?.requestId !== 'string' || !['city', 'street', 'house_num'].includes(request.field)) return;
    const site = typeof DisconSchedule === 'object' ? DisconSchedule : null;
    let result = { state: 'loading' };
    if (site) {
      install(site);
      if (request.field === 'house_num') {
        if (house?.context === context()) result = house;
      } else if (document.readyState !== 'loading') {
        const streets = site.streets;
        const values = request.field === 'city' && streets && !Array.isArray(streets) ? Object.keys(streets) :
          request.field === 'street' ? (Array.isArray(streets) ? streets : streets?.[document.getElementById('city')?.value]) : null;
        if (Array.isArray(values) && values.every(value => typeof value === 'string')) result = { state: 'ready', values };
      }
    }
    const { state, values } = result;
    document.dispatchEvent(new CustomEvent('ua-shutdowns-list-status', {
      detail: JSON.stringify({ requestId: request.requestId, state, ...(values ? { values } : {}) })
    }));
  });
})();
