'use strict';

const PopupAddressList = {
  create({ onOpen, onEdit, onMenu, onShare, lookupMessage }) {
    const { byId, make, makeIcon } = PopupDom;
    const addressRows = new Map();
    const addressFeedback = new Map();
    function feedback(addressId, key, tone) {
      const feedback = { key, tone };
      if (key) addressFeedback.set(addressId, feedback);
      else addressFeedback.delete(addressId);
      if (key === 'address_save_success') setTimeout(() => {
        if (addressFeedback.get(addressId) !== feedback) return;
        addressFeedback.delete(addressId);
        addressRows.get(addressId)?.feedback?.remove();
      }, 3000);
    }
    function render({ addresses, date, currentPage, refreshIssues, scheduleStatuses, busy, loadingAddresses = new Set() }) {
      const container = byId('address-list');
      container.replaceChildren();
      addressRows.clear();
      const groups = [...DtekSites.regions, { id: '', name: I18n.t('address_list_unassigned_region_heading') }];
      const today = DtekSchedule.dateKey();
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
          regionView.addEventListener('click', () => onOpen(items[0], { view: true, viewScope: 'region' }));
          heading.append(regionView);
        } else heading.textContent = regionName;
        section.append(heading);
        if (!region.id) section.append(make('p', 'address-lookup-issue region-assignment-issue', I18n.t('address_list_unassigned_region_hint')));
        const emergency = scheduleStatuses[region.id]?.status === 'emergency';
        const suspended = emergency && date >= today;
        let refreshNoticeShown = false;
        for (const address of items) {
          const schedule = DtekSchedule.forDate(address, date);
          const queue = schedule ? (schedule.queue ?? address.queue) : address.queue;
          const row = make('article', 'address-card');
          const info = make('div', 'address-info');
          const city = make('span', 'address-city');
          const cityView = make('button', 'address-city-name address-component-view', address.city);
          cityView.type = 'button';
          cityView.disabled = busy;
          cityView.title = I18n.t('address_view_site_action');
          cityView.setAttribute('aria-label', `${cityView.title}: ${address.city}`);
          cityView.addEventListener('click', () => region.id ? onOpen(address, { view: true, viewScope: 'city' }) : onEdit(address));
          city.append(cityView);
          const queueLabel = (queue ? I18n.t('address_list_outage_group_label', [queue]) :
            I18n.t('address_list_outage_group_unknown'))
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
          view.addEventListener('click', () => region.id ? onOpen(address, { view: true }) : onEdit(address));
          street.append(view);
          info.append(city, street);
          const meta = make('div', 'address-meta');
          const refresh = make('button', 'address-refresh');
          refresh.type = 'button';
          refresh.disabled = busy;
          const updatedAt = DtekSchedule.lastUpdatedAt(address);
          const label = I18n.formatUpdatedAt(updatedAt);
          const lastUpdated = label ? I18n.t('address_last_updated', [I18n.dateTimeFormat({
            dateStyle: 'long', timeStyle: 'short'
          }).format(new Date(updatedAt))]) : I18n.t('address_last_updated_unknown');
          refresh.title = lastUpdated;
          refresh.setAttribute('aria-label', `${I18n.t(region.id ? 'address_refresh_action' : 'address_list_select_region_action')}: ${address.city}, ${address.street}, ${address.house}. ${lastUpdated}`);
          const refreshIcon = make('span', 'address-refresh-icon');
          const loading = loadingAddresses.has(address.id);
          refresh.setAttribute('aria-busy', String(loading));
          const refreshImage = loading ? make('img', 'ui-icon icon-loading') : makeIcon('refresh');
          if (loading) {
            refreshImage.src = 'images/loading.svg';
            refreshImage.alt = '';
            refreshImage.setAttribute('aria-hidden', 'true');
          }
          refreshIcon.append(refreshImage);
          const timestamp = make(label ? 'time' : 'span', 'address-refresh-time', label || I18n.t('address_last_updated_unknown'));
          if (label) timestamp.dateTime = new Date(updatedAt).toISOString();
          refresh.append(refreshIcon, timestamp);
          refresh.addEventListener('click', () => region.id ? onOpen(address) : onEdit(address));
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
          button.addEventListener('click', () => onMenu(address, button));
          const outages = make('div', 'address-outages');
          outages.setAttribute('aria-label', I18n.t('schedule_date_accessible_label', [I18n.formatDate(date)]));
          const available = DtekSchedule.isValid(schedule);
          if (suspended) {
            const notice = make('span', 'outage-note', I18n.t('schedule_emergency_status'));
            notice.setAttribute('role', 'status');
            outages.append(notice);
          } else if (available) {
            schedule.lines.forEach((line, index) => {
              if (schedule.lines.length > 1) outages.append(make('span', 'outage-line', I18n.t('schedule_supply_line_label', [String(index + 1)])));
              if (!line.length) outages.append(make('span', 'outage-note', I18n.t('schedule_no_outages')));
              for (const [start, end] of line) {
                outages.append(make('span', 'outage-interval', `${DtekSchedule.format(start)} – ${DtekSchedule.format(end)}`));
              }
            });
            if (!address.queueVerified) outages.append(make('span', 'outage-note', I18n.t('schedule_unverified_address')));
          } else {
            outages.append(make('span', 'outage-note', I18n.t(date < today ? 'schedule_history_date_missing' : 'schedule_selected_date_not_received')));
          }
          const actions = make('div', 'address-actions');
          const share = make('button', 'share-schedule');
          share.type = 'button';
          const canShare = suspended || available;
          share.dataset.available = String(canShare);
          share.disabled = busy || !canShare;
          share.title = canShare ? I18n.t('schedule_share_screen_title') : I18n.t('schedule_share_unavailable_tooltip');
          share.setAttribute('aria-label', I18n.t('schedule_share_address_accessible_label', [I18n.formatDate(date), `${address.city}, ${address.street}, ${address.house}`]));
          const shareIcon = makeIcon('share');
          share.append(shareIcon);
          share.addEventListener('click', () => { void onShare(address, region, schedule, date); });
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
          if (!emergency && !refreshNoticeShown && refreshIssue && refreshIssue.revision === address.revision &&
              refreshIssue.observedAt === DtekSchedule.lastUpdatedAt(address) && byId('auto-refresh-enabled').checked) {
            refreshNoticeShown = true;
            const notice = make('div', 'address-lookup-issue address-refresh-issue');
            notice.setAttribute('role', 'status');
            notice.append(make('span', '', I18n.t('auto_refresh_open_tab_hint')));
            const open = make('button', '', I18n.t('address_setup_open_action'));
            open.type = 'button';
            open.disabled = busy;
            open.addEventListener('click', () => onOpen(address, { automatic: true }));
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
      updateCurrentRows(currentPage);
      byId('empty-state').hidden = addresses.length > 0;
    }
    function updateCurrentRows(currentPage) {
      for (const { row, address } of addressRows.values()) {
        const current = AddressIdentity.matchesPage(address, currentPage);
        row.dataset.current = String(current);
        row.classList.toggle('address-card-current', current);
        if (current) row.setAttribute('aria-current', 'location');
        else row.removeAttribute('aria-current');
      }
    }
    function focusMenu(addressId) {
      addressRows.get(addressId)?.row.querySelector('.edit-address').focus();
    }
    return { render, feedback, markCurrent: updateCurrentRows, focusMenu };
  }
};
