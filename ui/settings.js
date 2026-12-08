'use strict';

const PopupSettings = {
  create({ isBusy, setBusy, status, notify, show, onLanguageChanged, reloadAddresses }) {
    const { byId, make } = PopupDom;
    let retrySettingsSave = null;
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
      notify(I18n.t('settings_save_success'));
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
      if (isBusy() || byId('settings-view').hidden || !retrySettingsSave) return;
      await retrySettingsSave();
    });
    async function saveLanguage(preference) {
      if (isBusy()) return;
      clearSettingsFailure();
      status();
      languageSelect.value = preference;
      setBusy(true);
      try {
        await I18n.setLanguage(preference);
        I18n.localizeDocument();
        onLanguageChanged();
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
      if (isBusy()) return;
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
      if (isBusy()) return;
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
      if (isBusy()) return;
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
        await reloadAddresses();
        settingsSaved();
      } catch {
        try { input.value = (await AddressSettings.loadPreferences()).archiveRetentionDays; } catch {}
        settingsFailed(() => saveArchiveRetention(value));
      } finally { setBusy(false); }
    }
    byId('archive-retention-days').addEventListener('change', event => saveArchiveRetention(event.target.value));

    function populate(preferences) {
      byId('auto-close-popups').checked = preferences.autoClosePopups;
      byId('auto-refresh-enabled').checked = preferences.autoRefreshMinutes > 0;
      byId('auto-refresh-settings').hidden = !byId('auto-refresh-enabled').checked;
      byId('auto-refresh-minutes').value = preferences.autoRefreshMinutes || 30;
      byId('archive-retention-days').value = preferences.archiveRetentionDays;
    }

    return { clearFailure: clearSettingsFailure, populate };
  }
};
