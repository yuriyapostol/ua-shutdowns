'use strict';

const I18n = (() => {
  let catalog = null;
  let systemSelection = null;
  const languages = Object.entries(I18nCatalogs).map(([value, messages]) => ({
    value, label: messages.locale_native_name.message
  }));
  const api = { t, languages, preference: 'system', init, setLanguage };

  // Chrome names the Bokmål catalog `no`; browsers can prefer `nb` instead.
  const catalogTag = value => value.replaceAll('_', '-').replace(/^nb(?=-|$)/i, 'no').toLowerCase();

  function t(key, substitutions = []) {
    if (!catalog) return chrome.i18n.getMessage(key, substitutions);
    const entry = catalog[key] || I18nCatalogs[I18nDefaultLocale][key];
    if (!entry) return '';
    const values = typeof substitutions === 'string' ? [substitutions] : substitutions;
    const placeholders = Object.fromEntries(Object.entries(entry.placeholders || {})
      .map(([name, value]) => [name.toLowerCase(), value.content]));
    // Replace in one pass so dollar signs in user data remain literal.
    return entry.message.replace(/\$([a-z0-9_@]+)\$|\$([1-9])|\$\$/gi, (_, name, index) => {
      if (name) return (placeholders[name.toLowerCase()] || '').replace(/\$([1-9])/g,
        (_, position) => String(values[+position - 1] ?? ''));
      return index ? String(values[+index - 1] ?? '') : '$';
    });
  }
  function applyLanguage(preference) {
    api.preference = Object.hasOwn(I18nCatalogs, preference) ? preference : 'system';
    catalog = api.preference === 'system' ? systemSelection?.catalog || null : I18nCatalogs[api.preference];
    configure();
  }
  async function resolveSystemLanguage() {
    // Preferred content languages are ordered independently of Chrome's UI language.
    try {
      const preferred = await chrome.i18n.getAcceptLanguages();
      let hasRussian = false;
      for (const value of preferred) {
        const locale = new Intl.Locale(value.replaceAll('_', '-'));
        if (locale.language === 'ru') hasRussian = true;
        let candidate = locale.baseName;
        while (candidate) {
          let key = Object.keys(I18nCatalogs).find(key =>
            catalogTag(key) === catalogTag(candidate));
          // A lone regional catalog also serves its base language, e.g. pt -> pt_PT.
          if (!key && !candidate.includes('-')) {
            const variants = Object.keys(I18nCatalogs).filter(key =>
              catalogTag(new Intl.Locale(key.replaceAll('_', '-')).language) === catalogTag(candidate));
            if (variants.length === 1) key = variants[0];
          }
          if (key) return { catalog: I18nCatalogs[key], locale: locale.toString() };
          candidate = candidate.includes('-') ? candidate.slice(0, candidate.lastIndexOf('-')) : '';
        }
      }
      // Apply this fallback only after checking every preferred language for a translation.
      if (hasRussian) return { catalog: I18nCatalogs.uk, locale: I18nCatalogs.uk.locale_format.message };
    } catch { /* Keep Chrome's catalog resolution if preferred languages are unavailable. */ }
    return null;
  }
  async function init() {
    const { interfaceLanguage } = await chrome.storage.local.get('interfaceLanguage');
    if (!Object.hasOwn(I18nCatalogs, interfaceLanguage)) systemSelection = await resolveSystemLanguage();
    applyLanguage(interfaceLanguage);
  }
  async function setLanguage(preference) {
    if (preference !== 'system' && !Object.hasOwn(I18nCatalogs, preference)) {
      throw new Error('Unsupported interface language');
    }
    await chrome.storage.local.set({ interfaceLanguage: preference });
    if (preference === 'system') systemSelection = await resolveSystemLanguage();
    applyLanguage(preference);
  }

  function configure() {
    // Fall back to Chrome's catalog resolution when no preferred language is supported.
    const language = t('locale_language');
    const defaultLocale = t('locale_format');
    const uiLocale = (api.preference === 'system' && systemSelection?.locale ||
      chrome.i18n.getUILanguage()).replaceAll('_', '-');
    const browserLocale = new Intl.Locale(uiLocale);
    const locale = catalogTag(browserLocale.language) === catalogTag(new Intl.Locale(language).language) &&
      (browserLocale.region || browserLocale.script) ? uiLocale : defaultLocale;
    const calendar = Intl.DateTimeFormat.supportedLocalesOf(locale).length ? null : I18nCalendars[language];
    function dateTimeFormat(options) {
      const formatter = new Intl.DateTimeFormat(calendar?.locale || locale, options);
      if (!calendar) return formatter;
      function formatToParts(value) {
        const date = new Date(value);
        const month = options.timeZone === 'UTC' ? date.getUTCMonth() : date.getMonth();
        const weekday = options.timeZone === 'UTC' ? date.getUTCDay() : date.getDay();
        const parts = formatter.formatToParts(date);
        return parts.map((part, index) => {
          if (part.type === 'month' && !/^\d+$/.test(part.value)) {
            return { ...part, value: calendar.months[options.month === 'short' || options.dateStyle === 'medium' ? 'short' : 'long'][month] };
          }
          if (part.type === 'weekday') return { ...part, value: calendar.weekdays[options.weekday === 'short' ? 'short' : 'long'][weekday] };
          if (part.type === 'literal' && parts[index + 1]?.type === 'hour' &&
              ['year', 'month', 'day', 'weekday', 'era'].includes(parts[index - 1]?.type)) {
            return { ...part, value: calendar.dateTimeSeparator };
          }
          if (part.type === 'literal' && part.value === '/') return { ...part, value: calendar.numericSeparator };
          return part;
        });
      }
      return { formatToParts, format: value => formatToParts(value).map(part => part.value).join('') };
    }
    // Stored dates use Gregorian years and ASCII digits regardless of display locale.
    const dateOptions = { timeZone: 'UTC', calendar: 'gregory', numberingSystem: 'latn' };
    const dateFormatter = dateTimeFormat({
      ...dateOptions, day: '2-digit', month: '2-digit', year: 'numeric'
    });
    const dateParts = dateFormatter.formatToParts(new Date('2006-11-23T12:00:00Z'));
    const dateOrder = dateParts.filter(part => ['year', 'month', 'day'].includes(part.type)).map(part => part.type);
    const dateTokens = { day: t('locale_date_day_token'), month: t('locale_date_month_token'), year: t('locale_date_year_token') };
    const datePlaceholder = dateParts.map(part => dateTokens[part.type] || part.value).join('');
    const escapePattern = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const datePattern = new RegExp('^' + dateParts.map(part => dateOrder.includes(part.type) ?
      (part.type === 'year' ? '(\\d{4})' : '(\\d{1,2})') : escapePattern(part.value)).join('') + '$');
    const intlLocale = new Intl.Locale(locale);
    const weekInfo = intlLocale.getWeekInfo?.() || intlLocale.weekInfo;
    const firstWeekday = weekInfo ? weekInfo.firstDay % 7 : Number(t('locale_week_first_day'));
    const direction = (intlLocale.getTextInfo?.() || intlLocale.textInfo)?.direction || 'ltr';

    function formatDate(key) {
      const [year, month, day] = key.split('-');
      const values = { year, month, day };
      return dateParts.map(part => values[part.type] || part.value).join('');
    }
    function parseDate(value) {
      const match = value.trim().match(datePattern);
      if (!match) return null;
      const values = Object.fromEntries(dateOrder.map((type, index) =>
        [type, match[index + 1].padStart(type === 'year' ? 4 : 2, '0')]));
      return `${values.year}-${values.month}-${values.day}`;
    }
    function sharedDate(date, compact = false) {
      const day = new Date(date + 'T12:00:00Z');
      const formatter = dateTimeFormat({ ...dateOptions, day: 'numeric', month: 'long', year: 'numeric' });
      const parts = formatter.formatToParts(day);
      const part = name => parts.find(item => item.type === name).value;
      // Some languages need inflected month or day forms in a sentence, beyond Intl's date context.
      const dateCatalog = catalog || I18nCatalogs[language.replaceAll('-', '_')];
      const monthText = dateCatalog?.['schedule_share_month_' + (day.getUTCMonth() + 1)]?.message || part('month');
      const dayText = dateCatalog?.['schedule_share_day_' + day.getUTCDate()]?.message || part('day');
      const fullDate = dateTimeFormat({ ...dateOptions, ...(compact ? { weekday: 'long', month: 'long', day: 'numeric' } : { dateStyle: 'full' }) }).format(day);
      return t(compact ? 'schedule_share_short_date_text' : 'schedule_share_date_text', [fullDate, t('schedule_share_weekday_' + day.getUTCDay()),
        dayText, monthText, part('year')]);
    }
    function localizeDocument(root = document) {
      root.documentElement.lang = language;
      root.documentElement.dir = direction;
      for (const element of root.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n);
      for (const attribute of ['title', 'aria-label', 'placeholder']) {
        for (const element of root.querySelectorAll(`[data-i18n-${attribute}]`)) {
          element.setAttribute(attribute, t(element.getAttribute(`data-i18n-${attribute}`)));
        }
      }
      const input = root.getElementById('schedule-date');
      input.placeholder = datePlaceholder;
      input.setAttribute('aria-label', `${t('date_input_accessible_label')}, ${datePlaceholder}`);
    }
    function formatUpdatedAt(value, now = Date.now()) {
      if (!Number.isFinite(value) || value < 0) return '';
      const date = new Date(value), today = new Date(now);
      if (!Number.isFinite(date.valueOf())) return '';
      const sameYear = date.getFullYear() === today.getFullYear();
      const sameDay = sameYear && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
      return dateTimeFormat({
        hour: '2-digit', minute: '2-digit',
        ...(!sameDay ? { day: 'numeric', month: 'short', ...(!sameYear ? { year: 'numeric' } : {}) } : {})
      }).format(date);
    }
    Object.assign(api, { language, locale, firstWeekday, direction, datePlaceholder, dateTimeFormat, formatDate, parseDate, sharedDate, formatUpdatedAt, localizeDocument });
  }
  configure();
  return api;
})();
