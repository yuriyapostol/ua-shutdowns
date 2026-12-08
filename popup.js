(async function() {
  'use strict';

  try { await I18n.init(); }
  catch { /* Keep the browser language; load() reports storage failures below. */ }
  I18n.localizeDocument();
  document.title = I18n.t('home_screen_title') + ' — UA Shutdowns: DTEK';

  const byId = id => document.getElementById(id);
  const fields = Object.fromEntries(['region', 'city', 'street', 'house'].map(field => [field, byId(field)]));
  const views = ['home', 'form', 'delete', 'settings', 'popup-offer', 'share', 'archives', 'archive-delete', 'identity-confirm', 'help'];
  let originalAddress = null;
  let pendingAddress = null;
  let archiveItems = [];
  let selectedArchiveId = null;
  let addresses = [];
  let refreshIssues = {};
  let currentPage = null;
  let currentPageRead = 0;
  const addressRows = new Map();
  const addressFeedback = new Map();
  let editingId = null;
  let addressMenu = null;
  let initialFields = {};
  let busy = true;
  let cityBeforeKyiv = '';
  let selectedDate = DtekSchedule.dateKey();
  let dateDraft = false;
  let calendarDate = selectedDate;
  let calendarOpener;
  let restoringCalendarFocus = false;
  let sharingText = '';
  let shareTemplates = [];
  let shareTemplateIndex = 0;
  let shareRequest = 0;
  let shareQrTimer;
  let shareCopyTimer;
  let shareCopyRequest = 0;
  let statusTimer;
  let retrySettingsSave = null;
  let additionOpen = false;
  let setupEditing = false;
  let setupEpoch = 0;
  let setupTimer;
  let setupDirty = false;
  let setupWork;
  let setupWorkEpoch = -1;
  let setupFields = '';
  let previewIssue = null;
  let fieldIssues = {};
  let validationAttempted = false;
  let draftWrites = Promise.resolve();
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
    if (busy) return;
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
    if (busy) return;
    setBusy(true);
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const result = await chrome.tabs.sendMessage(tab.id, { type: 'close-site-popup' }, { frameId: 0 });
      if (!result?.ok) throw new Error();
      await refreshPopupNotice();
    } catch { status(I18n.t('popup_notice_close_error'), true); }
    finally { setBusy(false); }
  });

  for (const select of document.querySelectorAll('select')) {
    select.addEventListener('pointermove', event => {
      const bounds = select.getBoundingClientRect();
      select.classList.toggle('over-select-arrow', event.target === select &&
        event.clientX >= bounds.right - 30 && event.clientX <= bounds.right - 6 &&
        event.clientY >= bounds.top + (bounds.height - 24) / 2 && event.clientY <= bounds.top + (bounds.height + 24) / 2);
    });
    select.addEventListener('pointerleave', () => select.classList.remove('over-select-arrow'));
  }

  function placeStatus() {
    const notice = byId('status');
    const targets = [['form', 'address-form-feedback'], ['identity-confirm', 'identity-form-feedback'],
      ['delete', 'delete-form-feedback'], ['home', 'home-feedback'], ['settings', 'settings-feedback'],
      ['archives', 'archives-feedback'], ['archive-delete', 'archive-delete-feedback'], ['popup-offer', 'popup-offer-feedback']];
    const target = targets.find(([view]) => !byId(view + '-view').hidden);
    const parent = byId(target ? target[1] : 'popup-status');
    if (notice.parentElement !== parent) parent.append(notice);
    notice.dataset.inline = String(!!target);
  }
  function status(message = '', error = false, tone = error ? 'error' : 'neutral') {
    clearTimeout(statusTimer);
    byId('status').textContent = message;
    byId('status').dataset.error = String(error);
    byId('status').dataset.tone = tone;
    placeStatus();
  }
  function addressStatus(addressId, key = '', error = false, tone = error ? 'error' : 'neutral') {
    const feedback = { key, tone };
    if (key) addressFeedback.set(addressId, feedback);
    else addressFeedback.delete(addressId);
    if (!byId('home-view').hidden) render();
    if (key === 'address_save_success') setTimeout(() => {
      if (addressFeedback.get(addressId) !== feedback) return;
      addressFeedback.delete(addressId);
      addressRows.get(addressId)?.feedback?.remove();
    }, 3000);
  }
  function dateStatus(message = '') {
    const notice = byId('date-feedback');
    notice.textContent = message;
    notice.hidden = !message;
  }
  function setBusy(value) {
    busy = value;
    if (value) { closeCalendar(false); closeAddressMenu(false); }
    for (const control of document.querySelectorAll('button, input, select, textarea, fieldset')) {
      control.disabled = value || control.dataset.available === 'false';
    }
    updateSaveButton();
  }
  function hasAddressChanges() {
    return Object.entries(fields).some(([name, input]) => input.value !== initialFields[name]);
  }
  function updateSaveButton() {
    const changed = hasAddressChanges();
    byId('save-address').disabled = busy || (editingId !== null && !changed);
    byId('save-address').dataset.current = String(!busy && editingId !== null && !changed);
    const label = I18n.t(editingId === null ? 'address_setup_save_action' : 'address_form_save_action');
    byId('save-address').title = label;
    byId('save-address').setAttribute('aria-label', label);
  }
  function show(view, title) {
    closeAddressMenu(false);
    if (view !== 'settings') clearSettingsFailure();
    shareCopyRequest++;
    shareCopyStatus();
    if (view !== 'form') {
      setupEpoch++; clearTimeout(setupTimer);
      if (additionOpen || setupEditing) { additionOpen = false; setupEditing = false; void discardDraft().catch(() => {}); }
    }
    closeCalendar(false);
    if (view !== 'identity-confirm') pendingAddress = null;
    if (view !== 'share') { sharingText = ''; shareRequest++; clearTimeout(shareQrTimer); }
    for (const name of views) byId(name + '-view').hidden = name !== view;
    placeStatus();
    placePopupNotice();
    byId('nav-back').hidden = view === 'home';
    const backLabel = view.startsWith('archive') ? I18n.t('archive_back') : view === 'identity-confirm' ? I18n.t('navigation_back_to_address_edit') : I18n.t('navigation_back_to_home');
    byId('nav-back').setAttribute('aria-label', backLabel);
    byId('nav-back').title = backLabel;
    byId('header-brand').textContent = 'UA Shutdowns: DTEK' + (view === 'help' ? '. ' +
      I18n.t('help_version_text', [chrome.runtime.getManifest().version]) : '');
    byId('screen-title').textContent = title;
    document.title = title + ' — UA Shutdowns: DTEK';
    status();
    byId('screen-title').tabIndex = -1;
    byId('screen-title').focus();
  }
  function home() {
    render();
    show('home', I18n.t('home_screen_title'));
  }
  function make(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function makeIcon(name, size = 24) {
    const icon = make('span', `ui-icon icon-${name}`);
    icon.setAttribute('aria-hidden', 'true');
    if (size !== 24) { icon.style.width = `${size}px`; icon.style.height = `${size}px`; }
    return icon;
  }
  function closeAddressMenu(restoreFocus = true) {
    if (!addressMenu) return;
    const { menu, opener } = addressMenu;
    addressMenu = null;
    menu.remove();
    opener.setAttribute('aria-expanded', 'false');
    opener.removeAttribute('aria-controls');
    if (restoreFocus && opener.isConnected) opener.focus();
  }
  function openAddressMenu(address, opener) {
    if (busy) return;
    const same = addressMenu?.opener === opener;
    closeAddressMenu(false);
    if (same) return;
    closeCalendar(false);
    const menu = make('div', 'address-menu');
    menu.id = 'address-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', opener.getAttribute('aria-label'));
    const items = addresses.filter(item => item.region === address.region);
    const index = items.findIndex(item => item.id === address.id);
    const actions = [
      ['address_menu_edit', 'edit', () => edit(address), true],
      ['address_menu_move_up', 'arrow-up', () => moveAddress(address, -1), index > 0],
      ['address_menu_move_down', 'arrow-down', () => moveAddress(address, 1), index < items.length - 1],
      ['address_menu_delete', 'delete', () => requestAddressDeletion(address), true]
    ];
    for (const [key, iconName, action, available] of actions) {
      if (!available) continue;
      const item = make('button', key === 'address_menu_delete' ? 'address-menu-delete' : '');
      const icon = makeIcon(iconName);
      item.append(icon, make('span', '', I18n.t(key)));
      item.type = 'button';
      item.setAttribute('role', 'menuitem');
      item.tabIndex = -1;
      item.addEventListener('click', () => { closeAddressMenu(); action(); });
      menu.append(item);
    }
    addressMenu = { menu, opener };
    opener.setAttribute('aria-expanded', 'true');
    opener.setAttribute('aria-controls', menu.id);
    document.body.append(menu);
    const bounds = opener.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(bounds.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(bounds.bottom + 4, window.innerHeight - menu.offsetHeight - 8))}px`;
    menu.querySelector('button:not(:disabled)').focus();
  }
  async function moveAddress(address, direction) {
    if (busy) return;
    status();
    setBusy(true);
    try {
      await AddressSettings.move(address.id, direction);
      addresses = await AddressSettings.list();
      render();
    } catch { status(I18n.t('address_menu_move_error'), true); }
    finally {
      setBusy(false);
      addressRows.get(address.id)?.row.querySelector('.edit-address').focus();
    }
  }
  document.addEventListener('pointerdown', event => {
    if (addressMenu && !addressMenu.menu.contains(event.target) && !addressMenu.opener.contains(event.target)) closeAddressMenu(false);
  });
  document.addEventListener('focusin', event => {
    if (addressMenu && !addressMenu.menu.contains(event.target) && event.target !== addressMenu.opener) closeAddressMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (!addressMenu) return;
    if (event.key === 'Escape') { event.preventDefault(); closeAddressMenu(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = [...addressMenu.menu.querySelectorAll('button:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
      (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
    items[next].focus();
  });
  window.addEventListener('resize', () => closeAddressMenu(false));
  document.addEventListener('scroll', () => closeAddressMenu(false), true);
  function render() {
    closeAddressMenu(false);
    if (!dateDraft) byId('schedule-date').value = I18n.formatDate(selectedDate);
    const today = DtekSchedule.dateKey();
    const shortcut = selectedDate === today ? 'today' : selectedDate === DtekSchedule.shiftDate(today, 1) ? 'tomorrow' : 'other';
    for (const name of ['today', 'tomorrow', 'other']) {
      byId('date-' + name).setAttribute('aria-pressed', String(name === shortcut));
    }
    for (const [id, offset] of [['date-previous', -1], ['date-next', 1]]) {
      const available = DtekSchedule.shiftDate(selectedDate, offset) !== null;
      byId(id).dataset.available = String(available);
      byId(id).disabled = busy || !available;
    }
    const container = byId('address-list');
    container.replaceChildren();
    addressRows.clear();
    const groups = [...DtekSites.regions, { id: '', name: I18n.t('address_list_unassigned_region_heading') }];
    for (const region of groups) {
      const items = addresses.filter(address => address.region === region.id);
      if (!items.length) continue;
      const section = make('section', 'address-group');
      const heading = make('h2');
      const regionName = region.id ? I18n.t('dtek_region_' + region.id + '_name') : region.name;
      if (region.id) {
        const regionView = make('button', 'address-component-view region-view', regionName);
        regionView.type = 'button';
        regionView.disabled = busy;
        regionView.title = I18n.t('address_view_site_action');
        regionView.setAttribute('aria-label', `${regionView.title}: ${regionName}`);
        regionView.addEventListener('click', () => openAddress(items[0], { view: true, viewScope: 'region' }));
        heading.append(regionView);
      } else heading.textContent = regionName;
      section.append(heading);
      if (!region.id) section.append(make('p', 'address-lookup-issue region-assignment-issue', I18n.t('address_list_unassigned_region_hint')));
      let refreshNoticeShown = false;
      for (const address of items) {
        const schedule = DtekSchedule.forDate(address, selectedDate);
        const queue = schedule ? (schedule.queue ?? address.queue) : address.queue;
        const row = make('article', 'address-card');
        const info = make('div', 'address-info');
        const city = make('span', 'address-city');
        const cityView = make('button', 'address-city-name address-component-view', address.city);
        cityView.type = 'button';
        cityView.disabled = busy;
        cityView.title = I18n.t('address_view_site_action');
        cityView.setAttribute('aria-label', `${cityView.title}: ${address.city}`);
        cityView.addEventListener('click', () => region.id ? openAddress(address, { view: true, viewScope: 'city' }) : edit(address));
        city.append(cityView);
        const queueLabel = I18n.t('address_list_outage_group_label', [queue || '—'])
          .replace(/^./u, letter => letter.toLocaleLowerCase(I18n.locale));
        city.append(make('span', 'address-queue', `, ${queueLabel}`));
        const street = make('strong', 'address-street');
        const view = make('button', 'address-view');
        view.type = 'button';
        view.disabled = busy;
        const viewLabel = I18n.t(region.id ? 'address_list_open_schedule_action' : 'address_list_select_region_action');
        view.title = viewLabel;
        view.setAttribute('aria-label', `${viewLabel}: ${address.city}, ${address.street}, ${address.house}`);
        view.append(make('span', 'address-street-name', address.street), make('span', 'address-building', `, ${address.house}`));
        view.addEventListener('click', () => region.id ? openAddress(address, { view: true }) : edit(address));
        street.append(view);
        info.append(city, street);
        const meta = make('div', 'address-meta');
        const refresh = make('button', 'address-refresh');
        refresh.type = 'button';
        refresh.disabled = busy;
        const updatedAt = DtekSchedule.lastUpdatedAt(address);
        const label = I18n.formatUpdatedAt(updatedAt);
        const lastUpdated = label ? I18n.t('address_last_updated', [new Intl.DateTimeFormat(I18n.locale, {
          dateStyle: 'long', timeStyle: 'short'
        }).format(new Date(updatedAt))]) : I18n.t('address_last_updated_unknown');
        refresh.title = lastUpdated;
        refresh.setAttribute('aria-label', `${I18n.t(region.id ? 'address_refresh_action' : 'address_list_select_region_action')}: ${address.city}, ${address.street}, ${address.house}. ${lastUpdated}`);
        const refreshIcon = make('span', 'address-refresh-icon');
        const refreshImage = makeIcon('refresh', 20);
        refreshIcon.append(refreshImage);
        const timestamp = make(label ? 'time' : 'span', 'address-refresh-time', label || I18n.t('address_last_updated_unknown'));
        if (label) timestamp.dateTime = new Date(updatedAt).toISOString();
        refresh.append(refreshIcon, timestamp);
        refresh.addEventListener('click', () => region.id ? openAddress(address) : edit(address));
        meta.append(refresh);
        info.append(meta);
        const button = make('button', 'edit-address');
        button.type = 'button';
        button.disabled = busy;
        button.title = I18n.t('address_menu_title');
        button.setAttribute('aria-label', `${button.title}: ${address.city}, ${address.street}, ${address.house}`);
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-expanded', 'false');
        const icon = makeIcon('more');
        button.append(icon);
        button.addEventListener('click', () => openAddressMenu(address, button));
        const outages = make('div', 'address-outages');
        outages.setAttribute('aria-label', I18n.t('schedule_date_accessible_label', [I18n.formatDate(selectedDate)]));
        const available = DtekSchedule.isValid(schedule);
        if (available) {
          schedule.lines.forEach((line, index) => {
            if (schedule.lines.length > 1) outages.append(make('span', 'outage-line', I18n.t('schedule_supply_line_label', [String(index + 1)])));
            if (!line.length) outages.append(make('span', 'outage-note', I18n.t('schedule_no_outages')));
            for (const [start, end] of line) {
              outages.append(make('span', 'outage-interval', `${DtekSchedule.format(start)} – ${DtekSchedule.format(end)}`));
            }
          });
        } else outages.append(make('span', 'outage-note', selectedDate < DtekSchedule.dateKey() ? I18n.t('schedule_history_date_missing') : I18n.t('schedule_selected_date_not_received')));
        if (available && !address.queueVerified) outages.append(make('span', 'outage-note', I18n.t('schedule_unverified_address')));
        const actions = make('div', 'address-actions');
        const share = make('button', 'share-schedule');
        share.type = 'button';
        share.dataset.available = String(available === true);
        share.disabled = busy || !available;
        share.title = available ? I18n.t('schedule_share_screen_title') : I18n.t('schedule_share_unavailable_tooltip');
        share.setAttribute('aria-label', I18n.t('schedule_share_address_accessible_label', [I18n.formatDate(selectedDate), `${address.city}, ${address.street}, ${address.house}`]));
        const shareIcon = makeIcon('share');
        share.append(shareIcon);
        share.addEventListener('click', () => { void shareSchedule(address, region, schedule); });
        actions.append(share, button);
        row.append(info, outages, actions);
        addressRows.set(address.id, { row, address });
        section.append(row);
        const feedback = addressFeedback.get(address.id);
        if (feedback) {
          const notice = make('p', 'address-feedback feedback-message', I18n.t(feedback.key));
          notice.setAttribute('role', 'status');
          notice.setAttribute('aria-live', 'polite');
          notice.dataset.tone = feedback.tone;
          notice.dataset.addressId = address.id;
          section.append(notice);
          addressRows.get(address.id).feedback = notice;
        }
        const refreshIssue = refreshIssues['automatic-refresh-issue:' + address.id];
        if (!refreshNoticeShown && refreshIssue && refreshIssue.revision === address.revision &&
            refreshIssue.observedAt === DtekSchedule.lastUpdatedAt(address) && byId('auto-refresh-enabled').checked) {
          refreshNoticeShown = true;
          const notice = make('div', 'address-lookup-issue address-refresh-issue');
          notice.setAttribute('role', 'status');
          notice.append(make('span', '', I18n.t('auto_refresh_open_tab_hint')));
          const open = make('button', '', I18n.t('address_setup_open_action'));
          open.type = 'button';
          open.disabled = busy;
          open.addEventListener('click', () => openAddress(address, { automatic: true }));
          notice.append(open);
          section.append(notice);
        }
        if (address.lookupIssue) {
          const notice = make('p', 'address-lookup-issue', lookupMessage(address.lookupIssue.field));
          notice.setAttribute('role', 'status');
          notice.dataset.field = address.lookupIssue.field;
          section.append(notice);
        }
      }
      container.append(section);
    }
    updateCurrentRows();
    byId('empty-state').hidden = addresses.length > 0;
  }
  function updateCurrentRows() {
    for (const { row, address } of addressRows.values()) {
      const current = AddressIdentity.matchesPage(address, currentPage);
      row.dataset.current = String(current);
      if (current) row.setAttribute('aria-current', 'location');
      else row.removeAttribute('aria-current');
    }
  }
  async function refreshCurrentAddress() {
    const request = ++currentPageRead;
    let page = null;
    try { page = (await activeAddressPage()).page; } catch { /* No readable DTEK page. */ }
    if (request !== currentPageRead) return;
    currentPage = page;
    updateCurrentRows();
  }
  function shareSchedule(address, region, schedule) {
    if (busy) return;
    try {
      shareTemplates = [DtekSchedule.toText(address, region, schedule), DtekSchedule.toText(address, region, schedule, { compact: true })];
      shareTemplateIndex = 0;
      sharingText = shareTemplates[0];
    } catch {
      status(I18n.t('schedule_share_schedule_missing_error'), true);
      return;
    }
    byId('share-text').value = sharingText;
    updateShareTemplateButtons();
    show('share', I18n.t('schedule_share_screen_title'));
    resizeShareText();
    updateShareQr();
  }
  function shareCopyStatus(message = '', error = false) {
    clearTimeout(shareCopyTimer);
    const notice = byId('share-copy-status');
    notice.textContent = message;
    notice.dataset.tone = error ? 'error' : 'neutral';
    notice.hidden = !message;
    if (message && !error) shareCopyTimer = setTimeout(() => shareCopyStatus(), 3000);
  }
  function updateShareTemplateButtons() {
    byId('share-template-previous').hidden = shareTemplateIndex === 0;
    byId('share-template-next').hidden = shareTemplateIndex >= shareTemplates.length - 1;
  }
  for (const [id, direction] of [['share-template-previous', -1], ['share-template-next', 1]]) {
    byId(id).addEventListener('click', () => {
      const next = shareTemplateIndex + direction;
      if (busy || byId('share-view').hidden || next < 0 || next >= shareTemplates.length) return;
      shareTemplates[shareTemplateIndex] = byId('share-text').value;
      shareTemplateIndex = next;
      byId('share-text').value = shareTemplates[next];
      shareCopyRequest++;
      shareCopyStatus();
      updateShareTemplateButtons();
      resizeShareText();
      updateShareQr();
      byId(direction === 1 ? 'share-template-previous' : 'share-template-next').focus();
    });
  }
  function resizeShareText() {
    const input = byId('share-text');
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
  }
  function updateShareQr(delay = 0) {
    sharingText = byId('share-text').value;
    const text = sharingText;
    const request = ++shareRequest;
    clearTimeout(shareQrTimer);
    byId('copy-shared-schedule').dataset.available = String(Boolean(text));
    byId('copy-shared-schedule').disabled = busy || !text;
    if (!text || !delay) byId('share-qr').replaceChildren();
    byId('share-qr-status').textContent = text ? I18n.t('schedule_share_qr_generating_status') : I18n.t('schedule_share_qr_empty_text_hint');
    byId('share-qr-status').hidden = false;
    if (!text) return;
    if (delay) shareQrTimer = setTimeout(() => { void renderShareQr(text, request); }, delay);
    else void renderShareQr(text, request);
  }
  async function renderShareQr(text, request) {
    try {
      const { scheduleQrSvg } = await import('./schedule-sharing.mjs');
      if (request !== shareRequest) return;
      const frame = make('div', 'share-qr-frame');
      frame.innerHTML = scheduleQrSvg(text, { title: I18n.t('home_screen_title'), alt: I18n.t('schedule_share_qr_accessible_description') });
      for (const position of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
        const corner = make('span', `qr-corner qr-corner-${position}`);
        corner.setAttribute('aria-hidden', 'true');
        frame.append(corner);
      }
      byId('share-qr').replaceChildren(frame);
      byId('share-qr-status').hidden = true;
    } catch {
      if (request !== shareRequest) return;
      byId('share-qr').replaceChildren();
      byId('share-qr-status').textContent = I18n.t('schedule_share_qr_generation_error');
    }
  }
  byId('share-message').addEventListener('click', event => {
    if (event.target === event.currentTarget) byId('share-text').focus();
  });
  byId('share-text').addEventListener('input', () => {
    shareCopyRequest++;
    shareCopyStatus();
    resizeShareText();
    status();
    updateShareQr(500);
  });
  byId('copy-shared-schedule').addEventListener('click', async () => {
    if (busy || !sharingText || byId('share-view').hidden) return;
    const request = ++shareCopyRequest;
    const text = sharingText;
    const current = () => request === shareCopyRequest && !byId('share-view').hidden && sharingText === text;
    shareCopyStatus();
    try {
      await navigator.clipboard.writeText(text);
      if (current()) shareCopyStatus(I18n.t('schedule_share_copy_success'));
    } catch {
      if (current()) shareCopyStatus(I18n.t('schedule_share_copy_error'), true);
    }
  });
  function selectDate(date) {
    if (busy) return;
    if (!DtekSchedule.validDate(date)) {
      byId('schedule-date').value = I18n.formatDate(selectedDate);
      return;
    }
    dateDraft = false;
    byId('schedule-date').removeAttribute('aria-invalid');
    dateStatus();
    selectedDate = date;
    closeCalendar(false);
    render();
    status();
  }
  function commitTypedDate() {
    if (busy || !dateDraft) return;
    const input = byId('schedule-date');
    const date = I18n.parseDate(input.value);
    if (!DtekSchedule.validDate(date)) {
      input.setAttribute('aria-invalid', 'true');
      dateStatus(I18n.t('date_input_invalid_error', [I18n.datePlaceholder]));
      return;
    }
    selectDate(date);
  }
  const dateInput = byId('schedule-date');
  let activeDatePart = null;
  let pointingAtDate = false;
  function datePartAtCaret(position = dateInput.selectionStart) {
    return [...dateInput.value.matchAll(/\d+/g)].slice(0, 3).find(part =>
      position >= part.index && position <= part.index + part[0].length);
  }
  function selectDatePart(onFocus = false) {
    if (document.activeElement !== dateInput || pointingAtDate || (!onFocus && dateInput.selectionStart !== dateInput.selectionEnd)) return;
    const part = datePartAtCaret(onFocus ? 0 : dateInput.selectionStart);
    if (!part) return;
    if (onFocus || activeDatePart !== part.index) {
      activeDatePart = part.index;
      dateInput.setSelectionRange(part.index, part.index + part[0].length);
    }
  }
  dateInput.addEventListener('pointerdown', () => { pointingAtDate = true; });
  document.addEventListener('pointerup', () => {
    if (!pointingAtDate) return;
    pointingAtDate = false;
    selectDatePart();
  });
  document.addEventListener('pointercancel', () => { pointingAtDate = false; });
  dateInput.addEventListener('blur', () => { activeDatePart = null; pointingAtDate = false; });
  document.addEventListener('selectionchange', () => selectDatePart());
  dateInput.addEventListener('input', () => {
    dateDraft = true;
    // Editing can move component boundaries; keep typing from triggering selection.
    activeDatePart = datePartAtCaret()?.index ?? null;
  });
  byId('schedule-date').addEventListener('change', commitTypedDate);
  byId('schedule-date').addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitTypedDate();
    } else if (event.key === 'Escape') {
      dateDraft = false;
      byId('schedule-date').value = I18n.formatDate(selectedDate);
      byId('schedule-date').removeAttribute('aria-invalid');
      dateStatus();
      status();
    } else if (event.altKey && event.key === 'ArrowDown') {
      event.preventDefault();
      toggleCalendar(event);
    }
  });
  byId('date-previous').addEventListener('click', () => selectDate(DtekSchedule.shiftDate(selectedDate, -1)));
  byId('date-next').addEventListener('click', () => selectDate(DtekSchedule.shiftDate(selectedDate, 1)));
  byId('date-today').addEventListener('click', () => selectDate(DtekSchedule.dateKey()));
  byId('date-tomorrow').addEventListener('click', () => selectDate(DtekSchedule.shiftDate(DtekSchedule.dateKey(), 1)));
  function localizeMonthOptions() {
    byId('calendar-month').replaceChildren();
    for (let index = 0; index < 12; index++) {
      const name = new Intl.DateTimeFormat(I18n.locale, { month: 'long', timeZone: 'UTC' })
        .format(new Date(Date.UTC(2024, index, 1)));
      const option = make('option', '', name);
      option.value = index + 1;
      byId('calendar-month').append(option);
    }
  }
  localizeMonthOptions();
  const calendarKey = (year, month, day) => `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const calendarDay = key => new Date(key + 'T12:00:00Z');
  const daysInMonth = (year, month) => {
    const date = calendarDay(calendarKey(year, month, 1));
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    return date.getUTCDate();
  };
  function closeCalendar(restoreFocus = true) {
    byId('date-calendar').hidden = true;
    for (const id of ['schedule-date', 'date-picker-toggle', 'date-other']) byId(id).setAttribute('aria-expanded', 'false');
    if (restoreFocus) {
      restoringCalendarFocus = true;
      try { calendarOpener?.focus(); }
      finally { restoringCalendarFocus = false; }
    }
  }
  function positionCalendar() {
    const panel = byId('date-calendar');
    if (panel.hidden) return;
    const viewport = document.documentElement;
    const anchor = byId('schedule-date-control').getBoundingClientRect();
    const gap = 3;
    const inset = 16;
    const below = Math.max(0, viewport.clientHeight - anchor.bottom - gap - inset);
    const above = Math.max(0, anchor.top - gap - inset);
    const openAbove = below < Math.min(panel.scrollHeight + 2, 220) && above > below;
    const available = openAbove ? above : below;
    panel.style.maxHeight = `${available}px`;
    const bounds = panel.getBoundingClientRect();
    panel.style.top = `${openAbove ? anchor.top - gap - bounds.height : anchor.bottom + gap}px`;
    panel.style.left = `${Math.max(inset, Math.min((anchor.left + anchor.right - bounds.width) / 2, viewport.clientWidth - bounds.width - inset))}px`;
  }
  function renderCalendar(focus = false) {
    const [year, month] = calendarDate.split('-').map(Number);
    byId('calendar-month').value = month;
    byId('calendar-year').value = year;
    byId('calendar-previous').disabled = year === 1 && month === 1;
    byId('calendar-next').disabled = year === 9999 && month === 12;
    byId('calendar-year-previous').disabled = year === 1;
    byId('calendar-year-next').disabled = year === 9999;
    const grid = byId('calendar-grid');
    grid.setAttribute('aria-label', new Intl.DateTimeFormat(I18n.locale, {
      month: 'long', year: 'numeric', timeZone: 'UTC'
    }).format(calendarDay(calendarKey(year, month, 1))));
    grid.replaceChildren();
    const headers = make('div');
    headers.setAttribute('role', 'row');
    for (let index = 0; index < 7; index++) {
      const name = new Intl.DateTimeFormat(I18n.locale, { weekday: 'short', timeZone: 'UTC' })
        .format(new Date(Date.UTC(2024, 0, 7 + (I18n.firstWeekday + index) % 7)));
      const header = make('span', '', name);
      header.setAttribute('role', 'columnheader');
      headers.append(header);
    }
    grid.append(headers);
    const offset = (calendarDay(calendarKey(year, month, 1)).getUTCDay() - I18n.firstWeekday + 7) % 7;
    const count = daysInMonth(year, month);
    const today = DtekSchedule.dateKey();
    let row;
    let focused;
    for (let slot = 0; slot < Math.ceil((offset + count) / 7) * 7; slot++) {
      if (slot % 7 === 0) {
        row = make('div');
        row.setAttribute('role', 'row');
        grid.append(row);
      }
      const cell = make('div');
      cell.setAttribute('role', 'gridcell');
      row.append(cell);
      const day = slot - offset + 1;
      if (day < 1 || day > count) continue;
      const key = calendarKey(year, month, day);
      cell.setAttribute('aria-selected', String(key === selectedDate));
      const button = make('button', 'calendar-day', day);
      button.type = 'button';
      button.dataset.date = key;
      button.tabIndex = key === calendarDate ? 0 : -1;
      button.setAttribute('aria-label', new Intl.DateTimeFormat(I18n.locale, {
        timeZone: 'UTC', dateStyle: 'full'
      }).format(calendarDay(key)));
      if (key === today) button.setAttribute('aria-current', 'date');
      button.addEventListener('click', () => { selectDate(key); closeCalendar(); });
      button.addEventListener('focus', () => {
        calendarDate = key;
        for (const item of grid.querySelectorAll('button')) item.tabIndex = item === button ? 0 : -1;
      });
      button.addEventListener('keydown', event => calendarKeydown(event, key));
      cell.append(button);
      if (key === calendarDate) focused = button;
    }
    positionCalendar();
    if (focus) focused?.focus();
  }
  function moveCalendarMonth(offset, focus = false) {
    const [year, month, day] = calendarDate.split('-').map(Number);
    const index = (year - 1) * 12 + month - 1 + offset;
    if (index < 0 || index >= 9999 * 12) return;
    const nextYear = Math.floor(index / 12) + 1;
    const nextMonth = index % 12 + 1;
    calendarDate = calendarKey(nextYear, nextMonth, Math.min(day, daysInMonth(nextYear, nextMonth)));
    renderCalendar(focus);
  }
  function calendarKeydown(event, key) {
    const weekday = (calendarDay(key).getUTCDay() - I18n.firstWeekday + 7) % 7;
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    if (Object.hasOwn(offsets, event.key)) {
      event.preventDefault();
      calendarDate = DtekSchedule.shiftDate(key, offsets[event.key]) || key;
      renderCalendar(true);
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      moveCalendarMonth((event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1), true);
    }
  }
  function openCalendar(opener, focusDays = true) {
    if (busy || !byId('date-calendar').hidden) return;
    calendarOpener = opener;
    calendarDate = selectedDate;
    byId('date-calendar').hidden = false;
    for (const id of ['schedule-date', 'date-picker-toggle', 'date-other']) byId(id).setAttribute('aria-expanded', 'true');
    renderCalendar(focusDays);
  }
  function toggleCalendar(event) {
    if (busy) return;
    if (!byId('date-calendar').hidden) { closeCalendar(); return; }
    if (event.currentTarget === byId('date-picker-toggle')) {
      dateInput.focus();
      selectDatePart(true);
      openCalendar(dateInput, false);
      return;
    }
    openCalendar(event.currentTarget);
  }
  byId('schedule-date').addEventListener('focus', () => {
    selectDatePart(true);
    if (!restoringCalendarFocus) openCalendar(byId('schedule-date'), false);
  });
  byId('schedule-date-control').addEventListener('click', event => {
    if (busy || event.target.closest('#date-picker-toggle')) return;
    byId('schedule-date').focus();
    openCalendar(byId('schedule-date'), false);
  });
  byId('date-other').setAttribute('aria-controls', 'date-calendar');
  byId('date-other').setAttribute('aria-expanded', 'false');
  byId('date-other').addEventListener('click', toggleCalendar);
  byId('date-picker-toggle').addEventListener('click', toggleCalendar);
  byId('calendar-previous').addEventListener('click', () => moveCalendarMonth(-1));
  byId('calendar-next').addEventListener('click', () => moveCalendarMonth(1));
  byId('calendar-year-previous').addEventListener('click', () => moveCalendarMonth(-12));
  byId('calendar-year-next').addEventListener('click', () => moveCalendarMonth(12));
  function changeCalendarMonth() {
    const year = Number(byId('calendar-year').value);
    const month = Number(byId('calendar-month').value);
    if (!Number.isInteger(year) || year < 1 || year > 9999) { renderCalendar(); return; }
    const day = Number(calendarDate.slice(-2));
    calendarDate = calendarKey(year, month, Math.min(day, daysInMonth(year, month)));
    renderCalendar();
  }
  byId('calendar-month').addEventListener('change', changeCalendarMonth);
  byId('calendar-year').addEventListener('change', changeCalendarMonth);
  document.defaultView?.addEventListener('resize', positionCalendar);
  document.addEventListener('scroll', event => {
    if (!byId('date-calendar').contains(event.target)) positionCalendar();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey && !byId('date-calendar').hidden) {
      const controls = [...byId('date-calendar').querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')]
        .filter(control => control.tabIndex >= 0);
      let target;
      if (!event.shiftKey && (event.target === dateInput || event.target === byId('date-picker-toggle'))) target = controls[0];
      else if (event.shiftKey && event.target === controls[0]) target = byId('date-picker-toggle');
      else if (!event.shiftKey && event.target === controls.at(-1) && !byId('date-next').disabled) target = byId('date-next');
      if (target) {
        event.preventDefault();
        target.focus();
      }
    }
    if (event.key === 'Escape' && !byId('date-calendar').hidden) {
      event.preventDefault();
      closeCalendar();
    }
  });
  document.addEventListener('click', event => {
    if (!byId('date-calendar').hidden && !event.target.closest('#date-calendar, #schedule-date-control, #date-other')) closeCalendar(false);
  });
  document.addEventListener('focusin', event => {
    if (!byId('date-calendar').hidden && !event.target.closest('#date-calendar, #schedule-date-control, #date-other')) closeCalendar(false);
  });
  function regionChanged() {
    const region = DtekSites.get(fields.region.value);
    if (region?.city) {
      if (!fields.city.readOnly) cityBeforeKyiv = fields.city.value;
      fields.city.value = region.city;
      fields.city.readOnly = true;
    } else {
      if (fields.city.readOnly) fields.city.value = cityBeforeKyiv;
      fields.city.readOnly = false;
    }
  }
  const formFields = () => Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value]));
  const adding = () => additionOpen && editingId === null && !byId('form-view').hidden;
  const editingForm = () => editingId !== null && !byId('form-view').hidden;
  const settingUp = () => adding() || (editingForm() && setupEditing);
  const editingContext = () => editingId ? { editingId, editingRevision: originalAddress.revision } : {};
  const lookupMessage = field => I18n.t({ city: 'address_city_missing', street: 'address_street_missing', house: 'address_house_missing' }[field]);
  function setFieldIssue(field, key, values = formFields(), required = false) {
    fieldIssues[field] = { key, values: { ...values }, required };
  }
  function validateAddressFields() {
    validationAttempted = true;
    const values = formFields();
    const keys = { region: 'address_validation_region_required', city: 'address_city_required',
      street: 'address_street_required', house: 'address_house_required' };
    for (const field of Object.keys(fields)) {
      const valid = field === 'region' ? !!DtekSites.get(values.region) : !!values[field].trim();
      if (!valid) setFieldIssue(field, keys[field], values, true);
      else if (fieldIssues[field]?.required) delete fieldIssues[field];
    }
    if (fieldIssues.region) siteNotice();
    refreshFieldIssue();
    return !Object.values(fieldIssues).some(issue => issue.required);
  }
  function refreshFieldIssue() {
    const address = editingId && addresses.find(item => item.id === editingId);
    const issue = previewIssue || address?.lookupIssue;
    const previous = issue?.fields || address;
    const order = ['region', 'city', 'street', 'house'];
    const current = formFields();
    const matches = issue && previous && order.slice(0, order.indexOf(issue.field) + 1).every(key => previous[key] === current[key]);
    for (const field of order) {
      const local = fieldIssues[field];
      if (local && order.slice(0, order.indexOf(field) + 1).some(key => local.values[key] !== current[key])) delete fieldIssues[field];
      const notice = byId(field + '-lookup-issue');
      const key = fieldIssues[field]?.key;
      notice.hidden = !key && (!matches || issue.field !== field);
      notice.textContent = key ? I18n.t(key) : notice.hidden ? '' : lookupMessage(field);
      if (notice.hidden) fields[field].removeAttribute('aria-invalid');
      else fields[field].setAttribute('aria-invalid', 'true');
    }
  }
  function siteNotice(message = '', canOpen = false) {
    const offer = byId('address-site-offer');
    const text = byId('address-site-message');
    const button = byId('open-address-site');
    if (text.textContent !== message) text.textContent = message;
    if (button.hidden !== !canOpen) button.hidden = !canOpen;
    if (offer.hidden !== !message) offer.hidden = !message;
  }
  function persistDraft(tabId) {
    const epoch = setupEpoch;
    const value = formFields();
    draftWrites = draftWrites.catch(() => {}).then(() => {
      if (settingUp() && epoch === setupEpoch) return AddressSetup.write(value, tabId, editingContext());
    }).catch(error => { throw Object.assign(error, { code: 'form-storage-error' }); });
    return draftWrites;
  }
  function discardDraft() {
    clearTimeout(setupTimer);
    draftWrites = draftWrites.catch(() => {}).then(() => AddressSetup.clear());
    return draftWrites;
  }
  function addressSiteLoading(tab, region) {
    const url = tab?.pendingUrl || tab?.url;
    return tab?.status === 'loading' && DtekSites.forUrl(url)?.id === region &&
      new URL(url).pathname.startsWith('/ua/shutdowns');
  }
  async function activeAddressPage() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id == null) return { tab, page: null };
    try {
      const page = await chrome.tabs.sendMessage(tab.id, { type: 'read-address-page' }, { frameId: 0 });
      return { tab, page: page?.ok ? page.fields : null, pageToken: page?.pageToken };
    } catch { return { tab, page: null }; }
  }
  function synchronizeDraft(epoch = setupEpoch) {
    if (setupWorkEpoch === epoch) return setupWork;
    setupWorkEpoch = epoch;
    setupWork = applyDraft(epoch);
    return setupWork;
  }
  async function applyDraft(epoch) {
    if (!settingUp() || epoch !== setupEpoch) return;
    const value = formFields();
    if (!value.region) { siteNotice(); return; }
    try {
      const { tab, page } = await activeAddressPage();
      if (!settingUp() || epoch !== setupEpoch || JSON.stringify(value) !== JSON.stringify(formFields())) return;
      if (page?.region !== value.region) {
        if (addressSiteLoading(tab, value.region)) { siteNotice(); return; }
        siteNotice(I18n.t('address_setup_open_hint', [I18n.t('dtek_region_' + value.region + '_name')]), true);
        return;
      }
      if (previewIssue && JSON.stringify(previewIssue.fields) === JSON.stringify(value)) { siteNotice(); return; }
      await persistDraft(tab.id);
      if (!settingUp() || epoch !== setupEpoch || JSON.stringify(value) !== JSON.stringify(formFields())) return;
      if (JSON.stringify(value) === JSON.stringify(page)) { setupDirty = false; siteNotice(); return; }
      const result = await chrome.tabs.sendMessage(tab.id, { type: 'preview-address-draft', fields: value }, { frameId: 0 });
      if (settingUp() && epoch === setupEpoch && JSON.stringify(value) === JSON.stringify(formFields())) {
        setupDirty = !result?.ok;
        previewIssue = result?.missingField ? { field: result.missingField, fields: value } : null;
        if (fieldIssues.house?.key === 'address_setup_not_found') delete fieldIssues.house;
        if (result?.notFound && !result?.missingField) setFieldIssue('house', 'address_setup_not_found', value);
        refreshFieldIssue();
        siteNotice(result?.ok || result?.missingField || result?.notFound ? '' : I18n.t('address_setup_unavailable'),
          !result?.ok && !result?.missingField && !result?.notFound);
      }
    } catch (error) {
      if (settingUp() && epoch === setupEpoch) {
        if (error.code === 'form-storage-error') status(error.message || I18n.t('address_save_error'), true);
        else siteNotice(I18n.t('address_setup_unavailable'), true);
      }
    }
  }
  async function checkEditingSite(epoch = setupEpoch) {
    if (!editingForm() || epoch !== setupEpoch) return;
    const region = fields.region.value;
    if (!region) { siteNotice(); return; }
    try {
      const { tab, page } = await activeAddressPage();
      if (!editingForm() || epoch !== setupEpoch || fields.region.value !== region) return;
      if (page?.region === region || addressSiteLoading(tab, region)) siteNotice();
      else siteNotice(I18n.t('address_setup_open_hint', [I18n.t('dtek_region_' + region + '_name')]), true);
    } catch {
      if (editingForm() && epoch === setupEpoch) siteNotice(I18n.t('address_setup_unavailable'), true);
    }
  }
  function draftChanged() {
    updateSaveButton();
    if (validationAttempted) validateAddressFields();
    else refreshFieldIssue();
    if (editingForm() && !setupEditing) { void checkEditingSite(++setupEpoch); return; }
    if (!settingUp()) return;
    const value = JSON.stringify(formFields());
    if (value === setupFields) return;
    setupFields = value;
    const epoch = ++setupEpoch;
    setupDirty = true;
    void persistDraft().catch(error => {
      if (settingUp() && epoch === setupEpoch) status(error.message || I18n.t('address_save_error'), true);
    });
    clearTimeout(setupTimer);
    setupTimer = setTimeout(() => { void synchronizeDraft(); }, 350);
  }
  async function initializeAddition(seed, epoch) {
    const before = JSON.stringify(formFields());
    try {
      const { tab, page } = await activeAddressPage();
      if (!adding() || epoch !== setupEpoch || before !== JSON.stringify(formFields())) return;
      if (!seed && page) {
        for (const [name, input] of Object.entries(fields)) input.value = page[name] || '';
        cityBeforeKyiv = fields.city.value;
        regionChanged();
        setupFields = JSON.stringify(formFields());
        updateSaveButton();
      }
      const initialized = JSON.stringify(formFields());
      await persistDraft(page?.region === fields.region.value || addressSiteLoading(tab, fields.region.value) ? tab.id : undefined);
      if (!adding() || epoch !== setupEpoch || initialized !== JSON.stringify(formFields())) return;
      // Opening the form only reads the site. Only user edits start a preview.
      if (fields.region.value && page?.region !== fields.region.value && !addressSiteLoading(tab, fields.region.value)) {
        siteNotice(I18n.t('address_setup_open_hint', [I18n.t('dtek_region_' + fields.region.value + '_name')]), true);
      }
    } catch (error) {
      if (adding() && epoch === setupEpoch) {
        if (error.code === 'form-storage-error') status(error.message || I18n.t('address_save_error'), true);
        else siteNotice(I18n.t('address_setup_unavailable'), true);
      }
    }
  }
  byId('open-address-site').addEventListener('click', async () => {
    if (busy || byId('form-view').hidden || !fields.region.value) return;
    clearTimeout(setupTimer);
    setupEpoch++;
    siteNotice();
    setBusy(true);
    if (editingForm()) setupEditing = true;
    try {
      await persistDraft();
      const response = await chrome.runtime.sendMessage({ type: 'open-address-setup', fields: formFields(), ...editingContext() });
      if (!response?.ok) throw new Error();
      siteNotice();
    } catch (error) {
      if (error.code === 'form-storage-error') status(error.message || I18n.t('address_save_error'), true);
      else siteNotice(I18n.t('address_setup_unavailable'), true);
    }
    finally { setBusy(false); }
  });
  function edit(address = null, seed = null, issue = null) {
    if (busy) return;
    setupEpoch++;
    setupDirty = false;
    setupWork = null;
    setupWorkEpoch = -1;
    clearTimeout(setupTimer);
    siteNotice();
    previewIssue = issue;
    fieldIssues = {};
    validationAttempted = false;
    setupEditing = !!address && !!seed;
    if (address && !seed) void discardDraft().catch(() => {});
    additionOpen = !address;
    editingId = address?.id || null;
    originalAddress = address ? { ...address } : null;
    fields.city.readOnly = false;
    for (const field of Object.keys(fields)) fields[field].value = seed?.[field] ?? address?.[field] ?? '';
    cityBeforeKyiv = fields.city.value;
    regionChanged();
    setupFields = JSON.stringify(formFields());
    initialFields = Object.fromEntries(Object.entries(fields).map(([name, input]) => [name, address?.[name] ?? input.value]));
    updateSaveButton();
    show('form', editingId ? I18n.t('address_edit_screen_title') : I18n.t('address_add_screen_title'));
    refreshFieldIssue();
    if (!address) void initializeAddition(seed, setupEpoch);
    else void checkEditingSite(setupEpoch);
  }
  async function openAddress(address, { automatic = false, view = false, viewScope = 'address' } = {}) {
    if (busy) return;
    setBusy(true);
    addressStatus(address.id, 'address_open_schedule_pending');
    try {
      if (automatic || view) {
        const response = await chrome.runtime.sendMessage({ type: view ? 'view-address' : 'open-auto-refresh-address', addressId: address.id,
          ...(view && viewScope !== 'address' ? { viewScope } : {}) });
        if (!response?.ok) throw new Error(response?.error);
      } else await AddressNavigation.open(address);
      addressStatus(address.id);
      if (view) window.close();
    } catch {
      addressStatus(address.id, 'address_open_schedule_retry_error', true);
    } finally {
      setBusy(false);
      if (!byId('home-view').hidden) render();
    }
  }

  for (const region of DtekSites.regions) {
    const option = make('option', '', `${I18n.t('dtek_region_' + region.id + '_name')} — ${I18n.t('dtek_operator_' + region.id + '_name')}`);
    option.value = region.id;
    fields.region.append(option);
  }
  async function dismissPopupOffer() {
    if (busy) return;
    setBusy(true);
    try {
      await AddressSettings.dismissPopupOffer();
      await refreshPopupNotice();
      home();
    } catch {
      status(I18n.t('popup_offer_response_save_error'), true);
    } finally { setBusy(false); }
  }
  byId('nav-back').addEventListener('click', () => {
    if (busy) return;
    if (!byId('archive-delete-view').hidden) { void openArchives(); return; }
    if (!byId('archives-view').hidden) { show('settings', I18n.t('settings_screen_title')); return; }
    if (!byId('popup-offer-view').hidden) void dismissPopupOffer();
    else if (!byId('identity-confirm-view').hidden) show('form', I18n.t('address_edit_screen_title'));
    else {
      home();
    }
  });
  byId('dismiss-popup-offer').addEventListener('click', dismissPopupOffer);
  byId('accept-popup-offer').addEventListener('click', async () => {
    if (busy) return;
    setBusy(true);
    try {
      await AddressSettings.savePreferences({ autoClosePopups: true });
      byId('auto-close-popups').checked = true;
      home();
      status(I18n.t('settings_popup_closing_enabled_status'));
    } catch {
      status(I18n.t('settings_save_error'), true);
    } finally { setBusy(false); }
  });
  byId('add-address').addEventListener('click', () => edit());
  byId('open-settings').addEventListener('click', () => { if (!busy) show('settings', I18n.t('settings_screen_title')); });
  byId('open-help').addEventListener('click', () => {
    if (busy) return;
    const ukrainian = I18n.language === 'uk';
    const root = 'https://github.com/yuriyapostol/ua-shutdowns';
    const source = byId('help-source-link');
    const developer = byId('help-developer-link');
    source.textContent = I18n.t('help_source_link');
    developer.textContent = I18n.t('help_developer_name');
    const project = I18n.t('help_project_text', ['{source-link}', '{developer-link}']);
    byId('help-project').replaceChildren(...project.split(/(\{source-link\}|\{developer-link\})/).map(part =>
      part === '{source-link}' ? source : part === '{developer-link}' ? developer : make('span', '', part)));
    const readme = `${root}/blob/main/README${ukrainian ? '.uk' : ''}.md`;
    byId('help-guide-link').href = `${readme}#${ukrainian ? 'як-користуватися' : 'how-to-use'}`;
    byId('help-privacy-link').href = `${root}/blob/main/PRIVACY${ukrainian ? '.uk' : ''}.md`;
    byId('help-changelog-link').href = `${root}/blob/main/CHANGELOG${ukrainian ? '.uk' : ''}.md`;
    show('help', I18n.t('help_screen_title'));
  });
  for (const input of Object.values(fields)) {
    const changed = () => { if (input === fields.region) regionChanged(); draftChanged(); };
    input.addEventListener('input', changed);
    input.addEventListener('change', changed);
  }
  function addressSummary(address) {
    return [I18n.t('dtek_region_' + address.region + '_name'), address.city, address.street, address.house].join(', ');
  }
  function reportAddressError(error) {
    const fieldError = { 'duplicate-address': ['house', 'address_save_duplicate_error'],
      'ambiguous-locality': ['city', 'locality_ambiguous'] }[error.code];
    if (fieldError || error.code === 'address-required') {
      if (byId('form-view').hidden) show('form', I18n.t(editingId ? 'address_edit_screen_title' : 'address_add_screen_title'));
      if (fieldError) { setFieldIssue(...fieldError); refreshFieldIssue(); }
      else validateAddressFields();
      status();
    } else {
      const warning = ['address-conflict', 'address-deleted'].includes(error.code);
      status(error.message || I18n.t('address_save_error'), true, warning ? 'warning' : 'error');
    }
  }
  async function saveAddress(draft, newIdentity = false) {
    if (busy) return;
    setBusy(true);
    status(I18n.t('address_save_pending'));
    try {
      if (!draft.id) {
        clearTimeout(setupTimer);
        if (setupDirty) await synchronizeDraft();
        else if (setupWorkEpoch === setupEpoch) await setupWork;
      }
      const saved = await AddressSettings.upsert(draft.fields, draft.id, { newIdentity, expectedRevision: draft.revision });
      addresses = await AddressSettings.list();
      if (!draft.id) await refreshCurrentAddress();
      home();
      addressStatus(saved.id, 'address_save_success');
      if (!draft.id) {
        try {
          await discardDraft();
          const { tab, page, pageToken } = await activeAddressPage();
          let captured = false;
          if (page?.region === saved.region) {
            const response = await chrome.runtime.sendMessage({ type: 'capture-new-address',
              addressId: saved.id, tabId: tab.id, pageToken });
            if (!response?.ok) throw new Error();
            captured = response.captured;
          }
          if (!captured) await AddressNavigation.open(saved, { showAddresses: true });
          addresses = await AddressSettings.list();
          await refreshCurrentAddress();
          render();
        } catch { addressStatus(saved.id, 'address_setup_saved_retry', true); }
      }
    } catch (error) {
      reportAddressError(error);
    } finally { setBusy(false); }
  }
  byId('address-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || byId('form-view').hidden || (editingId !== null && !hasAddressChanges())) return;
    if (!validateAddressFields()) {
      status();
      const invalid = Object.keys(fields).find(field => fieldIssues[field]?.required);
      fields[invalid]?.focus();
      return;
    }
    try {
      const draft = { id: editingId, revision: originalAddress?.revision,
        fields: ScheduleStorage.profile(Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value]))) };
      if (originalAddress && AddressIdentity.requiresConfirmation(originalAddress, draft.fields)) {
        pendingAddress = draft;
        byId('identity-before').textContent = addressSummary(originalAddress);
        byId('identity-after').textContent = addressSummary(draft.fields);
        show('identity-confirm', I18n.t('address_identity_title'));
      } else await saveAddress(draft);
    } catch (error) { reportAddressError(error); }
  });
  for (const [id, newIdentity] of [['confirm-address-correction', false], ['confirm-address-replacement', true]]) {
    byId(id).addEventListener('click', () => {
      if (busy || byId('identity-confirm-view').hidden || !pendingAddress) return;
      void saveAddress(pendingAddress, newIdentity);
    });
  }
  function requestAddressDeletion(address) {
    if (busy) return;
    editingId = address.id;
    byId('delete-address-summary').textContent = I18n.t('address_delete_confirmation_question', [`${address.city}, ${address.street}, ${address.house}`]);
    byId('delete-address-archive-hint').textContent = address.queue
      ? I18n.t('address_delete_archive_retention_hint', [address.queue])
      : I18n.t('address_delete_archive_retention_unknown_hint');
    show('delete', I18n.t('address_delete_screen_title'));
  }
  byId('confirm-delete').addEventListener('click', async () => {
    if (busy || !editingId || byId('delete-view').hidden) return;
    setBusy(true);
    try {
      await AddressSettings.remove(editingId);
      addresses = await AddressSettings.list();
      home();
      status(I18n.t('address_delete_keep_archive_success'));
      statusTimer = setTimeout(() => status(), 3000);
    } catch { status(I18n.t('address_delete_error'), true); }
    finally { setBusy(false); }
  });
  const languageSelect = byId('interface-language');
  for (const { value, label } of I18n.languages) {
    const option = make('option', '', label);
    option.value = value;
    option.lang = value.replaceAll('_', '-');
    languageSelect.append(option);
  }
  languageSelect.value = I18n.preference;
  function clearSettingsFailure() {
    retrySettingsSave = null;
    byId('settings-save-error').hidden = true;
  }
  function settingsSaved() {
    clearSettingsFailure();
    status(I18n.t('settings_save_success'));
    statusTimer = setTimeout(() => status(), 3000);
  }
  function settingsFailed(retry) {
    status();
    retrySettingsSave = retry;
    byId('settings-save-error').hidden = false;
  }
  function settingsFieldIssue(id, key = '') {
    const input = byId(id);
    const notice = byId(id + '-issue');
    notice.hidden = !key;
    notice.textContent = key ? I18n.t(key) : '';
    if (key) {
      input.setAttribute('aria-invalid', 'true');
      notice.dataset.i18n = key;
    } else {
      input.removeAttribute('aria-invalid');
      delete notice.dataset.i18n;
    }
  }
  byId('retry-settings-save').addEventListener('click', async () => {
    if (busy || byId('settings-view').hidden || !retrySettingsSave) return;
    await retrySettingsSave();
  });
  async function saveLanguage(preference) {
    if (busy) return;
    clearSettingsFailure();
    status();
    languageSelect.value = preference;
    setBusy(true);
    try {
      await I18n.setLanguage(preference);
      I18n.localizeDocument();
      localizeMonthOptions();
      for (const option of fields.region.children) {
        if (!option.value) continue;
        option.textContent = `${I18n.t('dtek_region_' + option.value + '_name')} — ${I18n.t('dtek_operator_' + option.value + '_name')}`;
      }
      dateDraft = false;
      render();
      show('settings', I18n.t('settings_screen_title'));
      settingsSaved();
    } catch {
      languageSelect.value = I18n.preference;
      settingsFailed(() => saveLanguage(preference));
    } finally {
      setBusy(false);
      languageSelect.focus();
    }
  }
  languageSelect.addEventListener('change', () => saveLanguage(languageSelect.value));

  async function savePopupClosing(checked) {
    if (busy) return;
    clearSettingsFailure();
    status();
    const checkbox = byId('auto-close-popups');
    checkbox.checked = checked;
    setBusy(true);
    try {
      await AddressSettings.savePreferences({ autoClosePopups: checked });
      settingsSaved();
    } catch {
      checkbox.checked = !checked;
      settingsFailed(() => savePopupClosing(checked));
    } finally { setBusy(false); }
  }
  byId('auto-close-popups').addEventListener('change', event => savePopupClosing(event.target.checked));

  async function saveAutoRefresh(requested = null) {
    if (busy) return;
    clearSettingsFailure();
    status();
    const checkbox = byId('auto-refresh-enabled');
    const input = byId('auto-refresh-minutes');
    if (requested) { checkbox.checked = requested.enabled; input.value = requested.value; }
    const attempt = { enabled: checkbox.checked, value: input.value };
    const minutes = checkbox.checked ? Number(input.value) : 0;
    if (!Number.isInteger(minutes) || checkbox.checked && (minutes < 1 || minutes > 1440)) {
      byId('auto-refresh-settings').hidden = !checkbox.checked;
      settingsFieldIssue('auto-refresh-minutes', 'settings_auto_refresh_invalid');
      return;
    }
    settingsFieldIssue('auto-refresh-minutes');
    setBusy(true);
    try {
      await AddressSettings.savePreferences({ autoRefreshMinutes: minutes });
      byId('auto-refresh-settings').hidden = !checkbox.checked;
      settingsSaved();
    } catch {
      try {
        const preferences = await AddressSettings.loadPreferences();
        checkbox.checked = preferences.autoRefreshMinutes > 0;
        input.value = preferences.autoRefreshMinutes || 30;
        byId('auto-refresh-settings').hidden = !checkbox.checked;
      } catch { /* Retain the attempted values when preferences cannot be read. */ }
      settingsFailed(() => saveAutoRefresh(attempt));
    } finally { setBusy(false); }
  }
  byId('auto-refresh-enabled').addEventListener('change', () => saveAutoRefresh());
  byId('auto-refresh-minutes').addEventListener('change', () => saveAutoRefresh());

  async function saveArchiveRetention(value) {
    if (busy) return;
    clearSettingsFailure();
    status();
    const input = byId('archive-retention-days');
    input.value = value;
    const days = Number(value);
    if (!Number.isSafeInteger(days) || days < 1) {
      settingsFieldIssue('archive-retention-days', 'settings_archive_retention_invalid');
      return;
    }
    settingsFieldIssue('archive-retention-days');
    setBusy(true);
    try {
      await AddressSettings.savePreferences({ archiveRetentionDays: days });
      addresses = await AddressSettings.list();
      settingsSaved();
    } catch {
      try { input.value = (await AddressSettings.loadPreferences()).archiveRetentionDays; } catch {}
      settingsFailed(() => saveArchiveRetention(value));
    } finally { setBusy(false); }
  }
  byId('archive-retention-days').addEventListener('change', event => saveArchiveRetention(event.target.value));


  function archiveLabel(item) {
    const region = item.locality.region ? I18n.t('dtek_region_' + item.locality.region + '_name') : I18n.t('address_list_unassigned_region_heading');
    return `${region}, ${item.locality.name} — ${I18n.t('address_list_outage_group_label', [item.queue || '—'])}`;
  }
  function renderArchives() {
    const container = byId('archive-list');
    container.replaceChildren();
    if (!archiveItems.length) container.append(make('p', 'explanation', I18n.t('archives_empty')));
    for (const region of [...DtekSites.regions, { id: '' }]) {
      const items = archiveItems.filter(item => item.locality.region === region.id);
      if (!items.length) continue;
      const section = make('section', 'address-group');
      section.append(make('h2', '', I18n.t(region.id ? 'dtek_region_' + region.id + '_name' : 'address_list_unassigned_region_heading')));
      for (const item of items) {
        const row = make('article', 'address-card');
        const summary = make('div', 'archive-info');
        const heading = make('div', 'archive-heading');
        const city = make('span', 'archive-city-name', item.locality.name);
        city.title = item.locality.name;
        const queue = I18n.t('address_list_outage_group_label', [item.queue || '—'])
          .replace(/^./u, letter => letter.toLocaleLowerCase(I18n.locale));
        heading.append(city, make('span', 'address-queue', `, ${queue}`));
        const linkedAddresses = make('div', 'archive-addresses');
        for (const address of item.addresses) {
          const label = make('span', 'archive-address', `${address.street}, ${address.house}`);
          label.title = `${address.city}, ${address.street}, ${address.house}`;
          linkedAddresses.append(label);
        }
        if (!item.addresses.length) linkedAddresses.textContent = '—';
        summary.append(heading, linkedAddresses);
        const days = Object.values(item.days);
        const counts = make('div', 'address-outages archive-counts');
        for (const line of I18n.t('archive_counts', [String(days.length), String(days.reduce((count, versions) => count + versions.length, 0))]).split('\n')) {
          counts.append(make('span', '', line));
        }
        const actions = make('div', 'address-actions');
        const button = make('button', 'edit-address delete-archive');
        button.type = 'button';
        button.title = I18n.t('archive_delete_action');
        button.setAttribute('aria-label', I18n.t('archive_delete_action') + ': ' + archiveLabel(item));
        const icon = makeIcon('delete');
        button.append(icon);
        button.addEventListener('click', () => {
          if (busy) return;
          selectedArchiveId = item.id;
          byId('archive-delete-summary').textContent = archiveLabel(item) + ' · ' + I18n.t('archive_linked_addresses', [String(item.addressCount)]);
          show('archive-delete', I18n.t('archive_delete_action'));
        });
        actions.append(button);
        row.append(summary, counts, actions);
        section.append(row);
      }
      container.append(section);
    }
    if (byId('archives-view').hidden) show('archives', I18n.t('archives_title'));
    else if (byId('status').dataset.error === 'true') status();
  }
  async function refreshArchives() {
    archiveItems = await AddressSettings.archives();
    renderArchives();
  }
  async function openArchives() {
    if (busy) return;
    setBusy(true);
    try { await refreshArchives(); }
    catch { status(I18n.t('schedule_archive_read_error'), true); }
    finally { setBusy(false); }
  }
  byId('open-archives').addEventListener('click', () => { void openArchives(); });
  byId('confirm-archive-delete').addEventListener('click', async () => {
    if (busy || byId('archive-delete-view').hidden) return;
    setBusy(true);
    try {
      await AddressSettings.removeArchive(selectedArchiveId);
      addresses = await AddressSettings.list();
      await refreshArchives();
      status(I18n.t('archive_deleted'));
      statusTimer = setTimeout(() => status(), 3000);
    } catch { status(I18n.t('archive_delete_error'), true); }
    finally { setBusy(false); }
  });

  async function load() {
    let resume;
    let showAddressList = false;
    try {
      resume = await AddressSetup.read();
      const { addressListAfterAdd } = await chrome.storage.session.get('addressListAfterAdd');
      if (addressListAfterAdd != null) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        showAddressList = tab?.id === addressListAfterAdd;
        if (showAddressList) await chrome.storage.session.remove('addressListAfterAdd');
      }
      // Opening the popup only reads saved data. Re-saving the page's existing
      // table would advance observedAt and postpone the automatic refresh.
      const [saved, preferences, offer] = await Promise.all([
        AddressSettings.list(), AddressSettings.loadPreferences(), AddressSettings.shouldOfferPopupClosing()
      ]);
      addresses = saved;
      refreshIssues = await chrome.storage.session.get(null);
      await refreshCurrentAddress();
      byId('auto-close-popups').checked = preferences.autoClosePopups;
      byId('popup-notice-auto-close').checked = preferences.autoClosePopups;
      byId('auto-refresh-enabled').checked = preferences.autoRefreshMinutes > 0;
      byId('auto-refresh-settings').hidden = !byId('auto-refresh-enabled').checked;
      byId('auto-refresh-minutes').value = preferences.autoRefreshMinutes || 30;
      byId('archive-retention-days').value = preferences.archiveRetentionDays;
      home();
      if (resume?.resume) {
        setBusy(false);
        if (resume.editingId) {
          const address = addresses.find(item => item.id === resume.editingId && item.revision === resume.editingRevision);
          if (address) edit(address, resume.fields, resume.lookupIssue || null);
          else {
            await discardDraft();
            if (addresses.some(item => item.id === resume.editingId)) addressStatus(resume.editingId, 'address_edit_conflict', true, 'warning');
            else status(I18n.t('address_edit_conflict'), true, 'warning');
          }
        } else edit(null, resume.fields, resume.lookupIssue || null);
      } else if (offer && !showAddressList) show('popup-offer', I18n.t('popup_offer_screen_title'));
    } catch (error) { status(error.message || I18n.t('address_list_load_error'), true); }
    finally { setBusy(false); void refreshPopupNotice(); }
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && Object.keys(changes).some(key => key.startsWith('automatic-refresh-issue:'))) {
      for (const [key, change] of Object.entries(changes)) {
        if (!key.startsWith('automatic-refresh-issue:')) continue;
        if (change.newValue) refreshIssues[key] = change.newValue;
        else delete refreshIssues[key];
      }
      if (!busy && !byId('home-view').hidden) render();
    }
    if (area === 'session' && changes[AddressSetup.key]?.newValue?.fields && settingUp()) {
      const draft = changes[AddressSetup.key].newValue;
      if ((draft.editingId || null) === editingId && JSON.stringify(draft.fields) === JSON.stringify(formFields())) {
        previewIssue = draft.lookupIssue || null;
        refreshFieldIssue();
      }
    }
    if (area === 'local' && changes.autoClosePopups) {
      byId('popup-notice-auto-close').checked = changes.autoClosePopups.newValue === true;
      void refreshPopupNotice();
    } else if (area === 'local' && changes.popupOfferDismissedAt) {
      void refreshPopupNotice();
    }
    if (area !== 'local' || !(changes.scheduleData || changes.addressLookupResults)) return;
    AddressSettings.list().then(async saved => {
      addresses = saved;
      if (!byId('form-view').hidden && editingId) refreshFieldIssue();
      if (!busy && !byId('home-view').hidden) {
        await refreshCurrentAddress();
        if (!busy && !byId('home-view').hidden) render();
      }
      if (!busy && !byId('archives-view').hidden) {
        void AddressSettings.archives().then(items => {
          archiveItems = items;
          if (!busy && !byId('archives-view').hidden) renderArchives();
        }).catch(() => status(I18n.t('schedule_refresh_error'), true));
      }
    }).catch(() => { status(I18n.t('schedule_refresh_error'), true); });
  });
  function activePageChanged() {
    void refreshCurrentAddress();
    void refreshPopupNotice();
    if (settingUp()) void synchronizeDraft(++setupEpoch);
    else if (editingForm()) void checkEditingSite(++setupEpoch);
  }
  chrome.tabs.onActivated?.addListener(activePageChanged);
  chrome.tabs.onUpdated?.addListener((_id, changes, tab) => {
    if (tab.active && (changes.status || changes.url)) activePageChanged();
  });
  load();
})();
