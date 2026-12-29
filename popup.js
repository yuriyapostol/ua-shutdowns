(async function() {
  'use strict';

  try { await I18n.init(); }
  catch { /* Keep the browser language; load() reports storage failures below. */ }
  I18n.localizeDocument();
  document.title = I18n.t('home_screen_title') + ' — UA Shutdowns: DTEK';

  const { byId, make } = PopupDom;
  PopupDom.initSelectPointers();
  const fields = Object.fromEntries(['region', 'city', 'street', 'house'].map(field => [field, byId(field)]));
  const views = ['home', 'form', 'delete', 'settings', 'popup-offer', 'share', 'archives', 'archive-delete', 'identity-confirm', 'help'];
  let originalAddress = null;
  let pendingAddress = null;
  let addresses = [];
  let refreshIssues = {};
  const scheduleStatuses = {};
  const requestingRefresh = new Set();
  let currentPage = null;
  let currentPageRead = 0;
  let editingId = null;
  let initialFields = {};
  let busy = true;
  let cityBeforeKyiv = '';
  let statusTimer;
  let additionOpen = false;
  let setupEditing = false;
  let setupEpoch = 0;
  let setupTimer;
  let setupDirty = false;
  let setupWork;
  let setupWorkEpoch = -1;
  const formLoadingRequests = new Set();
  let pendingPreviewEpoch = null;
  let saveIconLoading = false;
  const pageRecovery = new Map();
  let reloadingAddressPage = null;
  let setupFields = '';
  let previewIssue = null;
  let fieldIssues = {};
  let validationAttempted = false;
  let draftWrites = Promise.resolve();
  const isBusy = () => busy;
  const reloadAddresses = async () => { addresses = await AddressSettings.list(); };
  const calendar = PopupCalendar.create({ isBusy, onChange: render, clearStatus: () => status() });
  const sharing = PopupSharing.create({ isBusy, show, status, onUnavailable: home,
    scheduleNotice(region, date) {
      return scheduleStatuses[region]?.status === 'emergency' && date >= DtekSchedule.dateKey()
        ? I18n.t('schedule_emergency_status') : '';
    }
  });
  const addressMenu = PopupAddressMenu.create({
    isBusy, getAddresses: () => addresses, onEdit: edit, onMove: moveAddress,
    onDelete: requestAddressDeletion, onOpen: () => calendar.close(false)
  });
  const addressList = PopupAddressList.create({
    onOpen: openAddress, onEdit: edit, onMenu: addressMenu.open, onShare: sharing.open, lookupMessage
  });
  const notices = PopupNotices.create({ isBusy, setBusy, status });
  const settings = PopupSettings.create({ isBusy, setBusy, status, notify, show, reloadAddresses,
    onLanguageChanged() {
      calendar.localize();
      for (const option of fields.region.children) {
        if (option.value) option.textContent = `${I18n.t('dtek_region_' + option.value + '_name')} — ${I18n.t('dtek_operator_' + option.value + '_name')}`;
      }
      render();
    }
  });
  const archives = PopupArchives.create({ isBusy, setBusy, status, notify, show, reloadAddresses });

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
  function notify(message) {
    status(message);
    statusTimer = setTimeout(() => status(), 3000);
  }
  function addressStatus(addressId, key = '', error = false, tone = error ? 'error' : 'neutral') {
    addressList.feedback(addressId, key, tone);
    if (!byId('home-view').hidden) render();
  }
  function setBusy(value) {
    busy = value;
    if (value) { calendar.close(false); addressMenu.close(false); }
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
    const loading = busy || reloadingAddressPage !== null || pendingPreviewEpoch === setupEpoch ||
      [...formLoadingRequests].some(request => request.epoch === setupEpoch);
    byId('save-address').setAttribute('aria-busy', String(loading));
    if (loading !== saveIconLoading) {
      saveIconLoading = loading;
      const icon = loading ? make('img', 'ui-icon icon-loading') : PopupDom.makeIcon('check');
      if (loading) {
        icon.src = 'images/loading.svg';
        icon.alt = '';
        icon.setAttribute('aria-hidden', 'true');
      }
      byId('save-address').replaceChildren(icon);
    }
    byId('save-address').disabled = busy || reloadingAddressPage !== null || (editingId !== null && !changed);
    byId('save-address').dataset.current = String(!busy && editingId !== null && !changed);
    const label = I18n.t(editingId === null ? 'address_setup_save_action' : 'address_form_save_action');
    byId('save-address').title = label;
    byId('save-address').setAttribute('aria-label', label);
  }
  async function withFormLoading(epoch, work) {
    const request = { epoch };
    formLoadingRequests.add(request);
    updateSaveButton();
    try { return await work(); }
    finally {
      formLoadingRequests.delete(request);
      if (pendingPreviewEpoch === epoch) pendingPreviewEpoch = null;
      updateSaveButton();
    }
  }
  function show(view, title) {
    addressMenu.close(false);
    if (view !== 'settings') settings.clearFailure();
    sharing.viewChanged(view);
    if (view !== 'form') {
      reloadingAddressPage = null;
      setupEpoch++; clearTimeout(setupTimer);
      if (additionOpen || setupEditing) { additionOpen = false; setupEditing = false; void discardDraft().catch(() => {}); }
    }
    calendar.close(false);
    if (view !== 'identity-confirm') pendingAddress = null;
    for (const name of views) byId(name + '-view').hidden = name !== view;
    placeStatus();
    notices.place();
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
      addressList.focusMenu(address.id);
    }
  }
  function render() {
    addressMenu.close(false);
    calendar.render();
    const loadingAddresses = new Set(requestingRefresh);
    for (const [key, value] of Object.entries(refreshIssues)) {
      if (key.startsWith('address-loading:') || key.startsWith('address-for-tab:') && value?.pending) {
        if (value?.id) loadingAddresses.add(value.id);
      }
    }
    addressList.render({ addresses, date: calendar.value, currentPage, refreshIssues, scheduleStatuses, busy, loadingAddresses });
  }
  async function refreshCurrentAddress() {
    const request = ++currentPageRead;
    let page = null;
    try { page = (await activeAddressPage()).page; } catch { /* No readable DTEK page. */ }
    if (request !== currentPageRead) return;
    currentPage = page;
    addressList.markCurrent(currentPage);
  }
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
  function lookupMessage(field) {
    return I18n.t({ city: 'address_city_missing', street: 'address_street_missing', house: 'address_house_missing' }[field]);
  }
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
  function addressSiteOpen(tab, region) {
    return DtekSites.forUrl(tab?.url)?.id === region && new URL(tab.url).pathname.startsWith('/ua/shutdowns');
  }
  async function activeAddressPage() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id == null) return { tab, page: null };
    try {
      const page = await chrome.tabs.sendMessage(tab.id, { type: 'read-address-page' }, { frameId: 0 });
      if (page?.ok) {
        if (reloadingAddressPage === tab.id) { reloadingAddressPage = null; updateSaveButton(); }
        return { tab, page: page.fields, pageToken: page.pageToken };
      }
    } catch { /* The document can outlive its extension's content script. */ }
    const region = DtekSites.forUrl(tab.url);
    if (!byId('form-view').hidden && region?.id === fields.region.value &&
        new URL(tab.url).pathname.startsWith('/ua/shutdowns') && tab.status !== 'loading') {
      if (!pageRecovery.has(tab.id)) {
        if (editingForm()) setupEditing = true;
        pageRecovery.set(tab.id, chrome.runtime.sendMessage({ type: 'restore-address-page', tabId: tab.id,
          fields: formFields(), ...editingContext() }).catch(() => ({ ok: false })));
      }
      const result = await pageRecovery.get(tab.id);
      if (result?.page?.ok) return { tab, page: result.page.fields, pageToken: result.page.pageToken };
      if (result?.reloading) {
        if (!byId('form-view').hidden) { reloadingAddressPage = tab.id; updateSaveButton(); }
        return { tab: { ...tab, status: 'loading' }, page: null };
      }
    }
    return { tab, page: null };
  }
  function synchronizeDraft(epoch = setupEpoch) {
    if (setupWorkEpoch === epoch) return setupWork;
    setupWorkEpoch = epoch;
    setupWork = withFormLoading(epoch, () => applyDraft(epoch));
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
        siteNotice(addressSiteOpen(tab, value.region) ? I18n.t('address_setup_unavailable') :
          I18n.t('address_setup_open_hint', [I18n.t('dtek_region_' + value.region + '_name')]), true);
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
        if (result?.emergency) siteNotice(I18n.t('schedule_emergency_status'));
        else siteNotice(result?.ok || result?.missingField || result?.notFound ? '' : I18n.t('address_setup_unavailable'),
          !result?.ok && !result?.missingField && !result?.notFound);
      }
    } catch (error) {
      if (settingUp() && epoch === setupEpoch) {
        if (error.code === 'form-storage-error') status(error.message || I18n.t('address_save_error'), true);
        else siteNotice(I18n.t('address_setup_unavailable'), true);
      }
    }
  }
  function checkEditingSite(epoch = setupEpoch) {
    return withFormLoading(epoch, () => readEditingSite(epoch));
  }
  async function readEditingSite(epoch) {
    if (!editingForm() || epoch !== setupEpoch) return;
    const region = fields.region.value;
    if (!region) { siteNotice(); return; }
    try {
      const { tab, page } = await activeAddressPage();
      if (!editingForm() || epoch !== setupEpoch || fields.region.value !== region) return;
      if (page?.region === region && scheduleStatuses[region]?.status === 'emergency') siteNotice(I18n.t('schedule_emergency_status'));
      else if (page?.region === region || addressSiteLoading(tab, region)) siteNotice();
      else if (addressSiteOpen(tab, region)) siteNotice(I18n.t('address_setup_unavailable'), true);
      else siteNotice(I18n.t('address_setup_open_hint', [I18n.t('dtek_region_' + region + '_name')]), true);
    } catch {
      if (editingForm() && epoch === setupEpoch) siteNotice(I18n.t('address_setup_unavailable'), true);
    }
  }
  function draftChanged() {
    updateSaveButton();
    if (validationAttempted) validateAddressFields();
    else refreshFieldIssue();
    if (editingForm()) setupEditing = true;
    if (!settingUp()) return;
    const value = JSON.stringify(formFields());
    if (value === setupFields) return;
    setupFields = value;
    const epoch = ++setupEpoch;
    pendingPreviewEpoch = epoch;
    updateSaveButton();
    if (editingForm()) void readEditingSite(epoch);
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
      } else if (page && scheduleStatuses[page.region]?.status === 'emergency') {
        siteNotice(I18n.t('schedule_emergency_status'));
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
    if (!address) void withFormLoading(setupEpoch, () => initializeAddition(seed, setupEpoch));
    else void checkEditingSite(setupEpoch);
  }
  async function openAddress(address, { automatic = false, view = false, viewScope = 'address' } = {}) {
    if (busy) return;
    if (!view) requestingRefresh.add(address.id);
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
      requestingRefresh.delete(address.id);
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
      await notices.refresh();
      home();
    } catch {
      status(I18n.t('popup_offer_response_save_error'), true);
    } finally { setBusy(false); }
  }
  byId('nav-back').addEventListener('click', () => {
    if (busy) return;
    if (!byId('archive-delete-view').hidden) { void archives.open(); return; }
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
      try {
        if (!draft.id || setupEditing) await discardDraft();
        const { tab, page, pageToken } = await activeAddressPage();
        let captured = false;
        const matches = draft.id ? AddressIdentity.matchesPage(saved, page) : page?.region === saved.region;
        if (matches) {
          const response = await chrome.runtime.sendMessage({ type: draft.id ? 'capture-saved-address' : 'capture-new-address',
            addressId: saved.id, tabId: tab.id, pageToken });
          if (!response?.ok) throw new Error();
          captured = response.captured;
        }
        if (!captured && (!draft.id || page?.region === saved.region)) {
          await AddressNavigation.open(saved, { showAddresses: true });
        }
        addresses = await AddressSettings.list();
        await refreshCurrentAddress();
        render();
      } catch { addressStatus(saved.id, 'address_setup_saved_retry', true); }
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
      if (editingForm() && setupEditing) {
        setBusy(true);
        try {
          clearTimeout(setupTimer);
          if (setupDirty) await synchronizeDraft();
          else if (setupWorkEpoch === setupEpoch) await setupWork;
        } finally { setBusy(false); }
      }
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
      notify(I18n.t('address_delete_keep_archive_success'));
    } catch { status(I18n.t('address_delete_error'), true); }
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
      const [saved, preferences, offer, statuses] = await Promise.all([
        AddressSettings.list(), AddressSettings.loadPreferences(), AddressSettings.shouldOfferPopupClosing(),
        chrome.storage.local.get(DtekSites.regions.map(({ id }) => DtekSchedule.statusKey(id)))
      ]);
      addresses = saved;
      for (const { id } of DtekSites.regions) scheduleStatuses[id] ??= statuses[DtekSchedule.statusKey(id)];
      refreshIssues = await chrome.storage.session.get(null);
      await refreshCurrentAddress();
      settings.populate(preferences);
      byId('popup-notice-auto-close').checked = preferences.autoClosePopups;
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
    finally { setBusy(false); void notices.refresh(); }
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') {
      for (const { id } of DtekSites.regions) {
        const change = changes[DtekSchedule.statusKey(id)];
        if (!change) continue;
        scheduleStatuses[id] = change.newValue;
        if (change.newValue?.status === change.oldValue?.status) continue;
        if (!byId('home-view').hidden) render();
        sharing.refreshNotice();
      }
    }
    const refreshStateKey = key => ['automatic-refresh-issue:', 'address-loading:', 'address-for-tab:'].some(prefix => key.startsWith(prefix));
    if (area === 'session' && Object.keys(changes).some(refreshStateKey)) {
      for (const [key, change] of Object.entries(changes)) {
        if (!refreshStateKey(key)) continue;
        if (change.newValue) refreshIssues[key] = change.newValue;
        else delete refreshIssues[key];
      }
      if (!byId('home-view').hidden) render();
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
      void notices.refresh();
    } else if (area === 'local' && changes.popupOfferDismissedAt) {
      void notices.refresh();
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
        void archives.refreshIfVisible().catch(() => status(I18n.t('schedule_refresh_error'), true));
      }
    }).catch(() => { status(I18n.t('schedule_refresh_error'), true); });
  });
  function activePageChanged() {
    void refreshCurrentAddress();
    void notices.refresh();
    if (settingUp()) void synchronizeDraft(++setupEpoch);
    else if (editingForm()) void checkEditingSite(++setupEpoch);
  }
  chrome.tabs.onActivated?.addListener(activePageChanged);
  chrome.tabs.onUpdated?.addListener((_id, changes, tab) => {
    if (changes.status === 'complete') {
      void pageRecovery.get(_id)?.then(result => {
        if (result) result.reloading = false;
        if (reloadingAddressPage === _id) { reloadingAddressPage = null; updateSaveButton(); }
      });
      if (reloadingAddressPage === _id) { reloadingAddressPage = null; updateSaveButton(); }
    }
    if (tab.active && (changes.status || changes.url)) activePageChanged();
  });
  load();
})();
