'use strict';

const PopupArchives = {
  create({ isBusy, setBusy, status, notify, show, reloadAddresses }) {
    const { byId, make, makeIcon } = PopupDom;
    let archiveItems = [];
    let selectedArchiveId = null;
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
            if (isBusy()) return;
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
      if (isBusy()) return;
      setBusy(true);
      try { await refreshArchives(); }
      catch { status(I18n.t('schedule_archive_read_error'), true); }
      finally { setBusy(false); }
    }
    byId('open-archives').addEventListener('click', () => { void openArchives(); });
    byId('confirm-archive-delete').addEventListener('click', async () => {
      if (isBusy() || byId('archive-delete-view').hidden) return;
      setBusy(true);
      try {
        await AddressSettings.removeArchive(selectedArchiveId);
        await reloadAddresses();
        await refreshArchives();
        notify(I18n.t('archive_deleted'));
      } catch { status(I18n.t('archive_delete_error'), true); }
      finally { setBusy(false); }
    });

    async function refreshIfVisible() {
      const items = await AddressSettings.archives();
      archiveItems = items;
      if (!isBusy() && !byId('archives-view').hidden) renderArchives();
    }

    return { open: openArchives, refreshIfVisible };
  }
};
