const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { i18nFixtureSource } = require('./i18n-fixture.cjs');
const read = file => readFileSync(require.resolve('../' + file), 'utf8');
const { readCatalogs, readCalendars, checkLocales, catalogBundle } = require('../scripts/check-locales.cjs');
const catalogs = readCatalogs();
function setup(locale, extra = '') {
  return vm.runInNewContext(i18nFixtureSource(locale) + '\n' + read('dtek-schedule.js') + '\n' + extra +
    '\n({ i18n: I18n, schedule: DtekSchedule });', { Intl, Date });
}

test('all discovered catalogs cover source keys and provide translator context and valid placeholders', () => {
  assert.equal(read('i18n-catalogs.js'), catalogBundle(), 'Regenerate bundled catalogs with --write');
  const result = checkLocales();
  assert.deepEqual(result.languages, Object.keys(catalogs).sort());
  assert.equal(result.messages, Object.keys(catalogs.en).length);
});

test('automatically selects Ukrainian, regional English or English fallback', () => {
  for (const [browser, language, locale] of [['uk', 'uk', 'uk-UA'], ['uk-UA', 'uk', 'uk-UA'],
    ['en-US', 'en', 'en-US'], ['en-GB', 'en', 'en-GB'], ['zz-ZZ', 'en', 'en-US']]) {
    const { i18n } = setup(browser);
    assert.equal(i18n.language, language);
    assert.equal(i18n.locale, locale);
    assert.equal(i18n.t('home_screen_title'), catalogs[language].home_screen_title.message);
  }
});

test('home titles and date shortcuts form one continuous phrase in every language', () => {
  for (const [locale, expected] of [
    ['bg', 'График за прекъсвания на тока за днес, утре или друга дата'],
    ['crh', 'Elektrik kesintileri cedveli bugünge, yarınğa ya da başqa bir künge'],
    ['cs', 'Rozvrh výpadků proudu na dnešek, zítřek nebo jiné datum'],
    ['da', 'Plan for strømafbrydelser for i dag, i morgen eller en anden dato'],
    ['de', 'Stromausfallplan für heute, morgen oder ein anderes Datum'],
    ['en', 'Power outage schedule for today, tomorrow or another date'],
    ['es', 'Horario de cortes de luz para hoy, mañana o para otra fecha'],
    ['et', 'Elektrikatkestuste ajakava tänaseks, homseks või muuks kuupäevaks'],
    ['fi', 'Sähkökatkoaikataulu tänään, huomenna tai muuna päivänä'],
    ['fr', 'Planning des coupures de courant pour aujourd’hui, demain ou une autre date'],
    ['hu', 'Áramszüneti ütemterv mára, holnapra vagy másik dátumra'],
    ['it', 'Programma delle interruzioni di corrente per oggi, domani o per un’altra data'],
    ['lt', 'Elektros atjungimų grafikas šiandienai, rytojui arba kitai datai'],
    ['lv', 'Elektrības atslēgumu grafiks šodienai, rītdienai vai citai dienai'],
    ['nl', 'Stroomonderbrekingsschema voor vandaag, morgen of een andere datum'],
    ['no', 'Plan for strømbrudd for i dag, i morgen eller en annen dato'],
    ['pl', 'Harmonogram wyłączeń prądu na dzisiaj, jutro lub na inną datę'],
    ['pt_PT', 'Horário de cortes de eletricidade para hoje, amanhã ou outra data'],
    ['ro', 'Programul întreruperilor de curent pentru azi, mâine sau altă dată'],
    ['sk', 'Rozvrh výpadkov prúdu na dnes, zajtra alebo iný dátum'],
    ['sv', 'Schema för strömavbrott för idag, imorgon eller ett annat datum'],
    ['uk', 'Графік відключень світла на сьогодні, завтра або іншу дату']
  ]) {
    const { i18n } = setup(locale.replaceAll('_', '-'));
    const continuation = i18n.t('date_shortcuts_sentence_prefix') + i18n.t('date_shortcut_today') + ', ' +
      i18n.t('date_shortcut_tomorrow') + ' ' + i18n.t('date_shortcuts_sentence_join') + i18n.t('date_shortcut_other');
    assert.equal(i18n.t('home_screen_title') + ' ' + continuation, expected, locale);
    assert.doesNotMatch(continuation, /[:：]/u, locale + ': no separate date label');
  }
});

test('date input formats and parses day/month order for each locale', () => {
  for (const [locale, display, hint, firstDay] of [['uk', '23.11.2026', 'ДД.ММ.РРРР', 1],
    ['en-US', '11/23/2026', 'MM/DD/YYYY', 0], ['en-GB', '23/11/2026', 'DD/MM/YYYY', 1]]) {
    const { i18n, schedule } = setup(locale);
    assert.equal(i18n.formatDate('2026-11-23'), display);
    assert.equal(i18n.parseDate(display), '2026-11-23');
    assert.equal(i18n.datePlaceholder, hint);
    assert.equal(i18n.firstWeekday, firstDay);
    for (const date of ['0001-01-01', '2024-02-29', '9999-12-31']) {
      assert.equal(i18n.parseDate(i18n.formatDate(date)), date);
    }
    assert.equal(i18n.parseDate('2026-11-23'), null);
    assert.equal(i18n.parseDate('invalid'), null);
    assert.equal(schedule.validDate(i18n.parseDate(locale === 'en-US' ? '02/30/2024' : locale === 'uk' ? '30.02.2024' : '30/02/2024')), false);
    assert.equal(schedule.validDate(i18n.parseDate(locale === 'en-US' ? '02/29/2024' : locale === 'uk' ? '29.02.2024' : '29/02/2024')), true);
  }
});

test('English sharing translates headings and lines without altering saved address data', () => {
  const { schedule } = setup('en-US');
  const address = { city: 'Обухів', street: 'Миру', house: '17', queue: '4.1' };
  const day = { date: '2026-11-23', queue: '5.2', lines: [[], [[1410, 1440]]] };
  const before = JSON.stringify({ address, day });
  assert.equal(schedule.toText(address, { id: 'krem', name: 'Київська область' }, day),
    'Power outages on Monday, November 23, 2026 (Kyiv region, Обухів, group 5.2):\nLine 1:\nNo outages\nLine 2:\n23:30 – 24:00');
  assert.equal(JSON.stringify({ address, day }), before);
  assert.throws(() => schedule.toText(address, null, day), /not been received/);
});

test('storage validation errors use the selected language', async () => {
  const context = vm.createContext({ URL });
  vm.runInContext(i18nFixtureSource('en-US') + '\n' + read('dtek-sites.js') + '\n' +
    read('dtek-schedule.js') + '\n' + read('address-identity.js') + '\n' + read('address-settings.js') + '\nglobalThis.settings = AddressSettings;', context);
  await assert.rejects(context.settings.upsert({ region: 'unknown' }), /Select a regional operator/);
  await assert.rejects(context.settings.upsert({ region: 'krem', city: '' }), /Enter the city/);
});

test('adding a third language needs only catalog metadata, not JavaScript changes', () => {
  const french = structuredClone(catalogs.en);
  french.locale_language.message = 'fr';
  french.locale_format.message = 'fr-FR';
  french.locale_week_first_day.message = '1';
  french.home_screen_title.message = 'Horaires des coupures';
  for (const [browser, expectedLocale] of [['fr', 'fr-FR'], ['fr-CA', 'fr-CA']]) {
    const api = vm.runInNewContext(i18nFixtureSource(browser, { fr: french }) + '\nI18n;', { Intl, Date });
    assert.equal(api.language, 'fr');
    assert.equal(api.locale, expectedLocale);
    assert.equal(api.t('home_screen_title'), 'Horaires des coupures');
    assert.equal(api.parseDate(api.formatDate('2024-02-29')), '2024-02-29');
    assert.match(api.sharedDate('2026-11-23'), /novembre/);
  }
});

test('date entry supports a new language with year-first dates and several literal separators', () => {
  const korean = structuredClone(catalogs.en);
  korean.locale_language.message = 'ko';
  korean.locale_format.message = 'ko-KR';
  const api = vm.runInNewContext(i18nFixtureSource('ko-KR', { ko: korean }) + '\nI18n;', { Intl, Date });
  assert.equal(api.formatDate('2026-11-23'), '2026. 11. 23.');
  assert.equal(api.parseDate('2026. 11. 23.'), '2026-11-23');
  assert.equal(api.parseDate('23.11.2026'), null);
});

test('named placeholders can be reordered and user values are inserted literally', () => {
  const { i18n } = setup('en-US');
  assert.equal(i18n.t('schedule_share_address_accessible_label', ['11/23/2026', 'Street $1, $DATE$']),
    'Share schedule for 11/23/2026: Street $1, $DATE$');
});

test('validation discovers added locales and rejects missing context or broken placeholders', () => {
  const { mkdtempSync, cpSync, writeFileSync, mkdirSync, rmSync } = require('node:fs');
  const { tmpdir } = require('node:os');
  const { join, resolve } = require('node:path');
  const root = mkdtempSync(join(tmpdir(), 'ua-shutdowns-locales-'));
  try {
    for (const filename of ['manifest.json', 'i18n.js', 'popup.html', 'popup.js', 'address-settings.js',
      'address-navigation.js', 'background.js', 'dtek-content-script.js', 'dtek-schedule.js', 'dtek-sites.js', 'address-identity.js', 'address-setup.js', 'ui', '_locales']) {
      cpSync(resolve(__dirname, '..', filename), join(root, filename), { recursive: true });
    }
    const french = structuredClone(catalogs.fr);
    french.locale_language.message = 'fr';
    french.locale_format.message = 'fr-FR';
    mkdirSync(join(root, '_locales/fr'), { recursive: true });
    const save = () => writeFileSync(join(root, '_locales/fr/messages.json'), JSON.stringify(french));
    save();
    assert.ok(checkLocales(root).languages.includes('fr'));
    french.date_shortcuts_sentence_prefix.message = '';
    save();
    assert.ok(checkLocales(root).languages.includes('fr'), 'An empty connective prefix is valid');
    french.date_shortcut_today.message = '';
    save();
    assert.throws(() => checkLocales(root), /empty message/, 'Date buttons must still have text');
    french.date_shortcut_today.message = catalogs.fr.date_shortcut_today.message;
    french.date_shortcuts_sentence_prefix.message = catalogs.fr.date_shortcuts_sentence_prefix.message;
    french.schedule_share_copy_error.description = catalogs.en.schedule_share_copy_error.description;
    save();
    assert.throws(() => checkLocales(root), /translate the English description/);
    french.schedule_share_copy_error.description = catalogs.en.help_summary.description;
    save();
    assert.throws(() => checkLocales(root), /translate the English description/);
    french.schedule_share_copy_error.description = catalogs.uk.schedule_share_copy_error.description;
    save();
    assert.throws(() => checkLocales(root), /translate the Ukrainian description/);
    delete french.schedule_share_copy_error.description;
    save();
    assert.throws(() => checkLocales(root), /missing translator description/);
    french.schedule_share_copy_error.description = catalogs.fr.schedule_share_copy_error.description;
    french.schedule_share_address_accessible_label.message = 'Schedule $MISSING$';
    save();
    assert.throws(() => checkLocales(root), /undefined placeholder MISSING/);
    french.schedule_share_address_accessible_label.message = catalogs.fr.schedule_share_address_accessible_label.message;
    save();
    const estonian = structuredClone(catalogs.et);
    const estonianFile = join(root, '_locales/et/messages.json');
    delete estonian.schedule_share_month_12;
    writeFileSync(estonianFile, JSON.stringify(estonian));
    assert.throws(() => checkLocales(root), /incomplete sharing date forms/);
    estonian.schedule_share_month_12 = catalogs.et.schedule_share_month_12;
    estonian.schedule_share_month_13 = catalogs.et.schedule_share_month_1;
    writeFileSync(estonianFile, JSON.stringify(estonian));
    assert.throws(() => checkLocales(root), /missing or extra message keys/);
    delete estonian.schedule_share_month_13;
    estonian.schedule_share_month_1 = { message: '$DAY$', description: 'Kuu nimi',
      placeholders: { day: { content: '$1', example: '23' } } };
    writeFileSync(estonianFile, JSON.stringify(estonian));
    assert.throws(() => checkLocales(root), /date forms must be literal text/);
    writeFileSync(estonianFile, JSON.stringify(catalogs.et));
    const hungarian = structuredClone(catalogs.hu);
    const hungarianFile = join(root, '_locales/hu/messages.json');
    delete hungarian.schedule_share_day_31;
    writeFileSync(hungarianFile, JSON.stringify(hungarian));
    assert.throws(() => checkLocales(root), /incomplete sharing date forms/);
    writeFileSync(hungarianFile, JSON.stringify(catalogs.hu));
    mkdirSync(join(root, 'store/crh'), { recursive: true });
    assert.throws(() => checkLocales(root), /store\/crh: locale is not supported by Chrome Web Store/);
    rmSync(join(root, 'store'), { recursive: true });
    const calendar = readCalendars().crh;
    const calendarFile = join(root, '_locales/crh/calendar.json');
    const brokenCalendar = structuredClone(calendar);
    brokenCalendar.months.long.pop();
    writeFileSync(calendarFile, JSON.stringify(brokenCalendar));
    assert.throws(() => checkLocales(root), /calendar months.long must contain 12 names/);
    brokenCalendar.months.long = calendar.months.long;
    delete brokenCalendar.description;
    writeFileSync(calendarFile, JSON.stringify(brokenCalendar));
    assert.throws(() => checkLocales(root), /calendar needs translator context/);
    rmSync(calendarFile);
    if (!Intl.DateTimeFormat.supportedLocalesOf('crh-UA').length) {
      assert.throws(() => checkLocales(root), /unsupported Intl locale needs calendar.json/);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('every catalog has working date input and sharing text without unresolved placeholders', () => {
  for (const [directory, catalog] of Object.entries(catalogs)) {
    const { i18n, schedule } = setup(directory.replaceAll('_', '-'));
    assert.equal(i18n.language, catalog.locale_language.message);
    for (const date of ['0001-01-01', '2024-02-29', '2026-11-23', '9999-12-31']) {
      assert.equal(i18n.parseDate(i18n.formatDate(date)), date, directory);
    }
    assert.doesNotMatch(i18n.sharedDate('2026-11-23'), /\$[A-Z_]+\$/, directory);
    const address = { city: 'Обухів', queue: '4.2' };
    const day = { date: '2026-12-08', lines: [[[150, 390], [720, 1110]]] };
    const compact = schedule.toText(address, { id: 'krem' }, day, { compact: true });
    assert.doesNotMatch(compact, /\$[A-Z_]+\$|2026|Обухів|4\.2/, directory);
    assert.equal(compact.split('\n').slice(1).join('\n'), '02:30 – 06:30\n12:00 – 18:30', directory);
    assert.match(schedule.toText(address, { id: 'krem' }, day), /2026.*Обухів.*4\.2/, directory);
  }
});

function storedLanguage(browser, initial = {}, preferredLanguages = [browser]) {
  const data = structuredClone(initial);
  let failSave = false;
  const chrome = { storage: { local: {
    async get() { return structuredClone(data); },
    async set(update) {
      if (failSave) throw new Error('Storage unavailable');
      Object.assign(data, structuredClone(update));
    }
  } } };
  const i18n = vm.runInNewContext(i18nFixtureSource(browser, {}, preferredLanguages) + '\nI18n;', { chrome, Intl, Date });
  return { i18n, data, chrome, failSave() { failSave = true; } };
}

test('system language follows preferred languages in order and preserves the selected region', async () => {
  for (const [preferred, language, locale] of [
    [['ja', 'uk-UA', 'en'], 'uk', 'uk-UA'],
    [['ja', 'zh', 'fr-CA', 'uk'], 'fr', 'fr-CA'],
    [['de-CH', 'uk'], 'de', 'de-CH'],
    [['ja', 'en-GB', 'uk'], 'en', 'en-GB'],
    [['UK_ua', 'en'], 'uk', 'uk-UA'],
    [['zh-Hant-TW', 'uk'], 'uk', 'uk-UA']
  ]) {
    const { i18n, data } = storedLanguage('en-US', {}, preferred);
    await i18n.init();
    assert.equal(i18n.preference, 'system');
    assert.equal(i18n.language, language);
    assert.equal(i18n.locale, locale);
    assert.equal(i18n.t('home_screen_title'), catalogs[language].home_screen_title.message);
    assert.equal(data.interfaceLanguage, undefined, 'Automatic selection must not save a manual choice');
  }
});

test('Russian preferences select Ukrainian only when no preferred language has a translation', async () => {
  for (const [browser, preferred] of [
    ['en-US', ['ru']], ['fr-FR', ['ja', 'ru-RU', 'zh']], ['ru-RU', ['ru-UA']],
    ['en-US', ['RU_us']], ['en-US', ['ja', 'ru', 'zh']]
  ]) {
    const { i18n, data } = storedLanguage(browser, {}, preferred);
    await i18n.init();
    assert.equal(i18n.preference, 'system');
    assert.equal(i18n.language, 'uk');
    assert.equal(i18n.locale, 'uk-UA');
    assert.equal(i18n.t('home_screen_title'), catalogs.uk.home_screen_title.message);
    assert.equal(i18n.formatDate('2026-11-23'), '23.11.2026');
    assert.equal(data.interfaceLanguage, undefined, 'The fallback must not save a manual selection');
  }
  for (const [preferred, language, locale] of [
    [['ru', 'en'], 'en', 'en-US'], [['ja', 'ru', 'de-DE'], 'de', 'de-DE'],
    [['ru-RU', 'en-GB'], 'en', 'en-GB'], [['ru', 'uk-UA'], 'uk', 'uk-UA'],
    [['ru', 'crh-UA'], 'crh', 'crh-UA'], [['ru', 'pt-PT'], 'pt-PT', 'pt-PT']
  ]) {
    const { i18n } = storedLanguage('ru-RU', {}, preferred);
    await i18n.init();
    assert.equal(i18n.language, language);
    assert.equal(i18n.locale, locale);
  }
});

test('manual choices override the Russian preference fallback and returning to system uses Ukrainian', async () => {
  const { i18n, data } = storedLanguage('ru-RU', { interfaceLanguage: 'fr' }, ['ja', 'ru']);
  await i18n.init();
  assert.equal(i18n.language, 'fr');
  await i18n.setLanguage('system');
  assert.equal(i18n.language, 'uk');
  assert.equal(data.interfaceLanguage, 'system');
  await i18n.setLanguage('en');
  assert.equal(i18n.language, 'en');
  const reopened = storedLanguage('ru-RU', data, ['ru']).i18n;
  await reopened.init();
  assert.equal(reopened.language, 'en');
  const withoutRussian = storedLanguage('ru-RU', {}, ['ja', 'zh']).i18n;
  await withoutRussian.init();
  assert.equal(withoutRussian.language, 'en', 'The rule depends on preferred languages, not just the UI language');
});

test('unmatched, empty or unavailable preferred languages retain UI language and default fallback', async () => {
  for (const [browser, language] of [['uk-UA', 'uk'], ['zz-ZZ', 'en']]) {
    for (const preferred of [[], ['zh', 'ja'], null]) {
      const { i18n, chrome } = storedLanguage(browser, {}, preferred);
      if (preferred === null) chrome.i18n.getAcceptLanguages = async () => { throw new Error('Unavailable'); };
      await i18n.init();
      assert.equal(i18n.language, language);
    }
  }
});

test('manual choice wins and returning to system rereads preferred languages', async () => {
  const { i18n, chrome } = storedLanguage('en-US', { interfaceLanguage: 'de' }, ['ja', 'uk']);
  await i18n.init();
  assert.equal(i18n.language, 'de');
  await i18n.setLanguage('system');
  assert.equal(i18n.language, 'uk');
  await i18n.setLanguage('fr');
  assert.equal(i18n.language, 'fr');
  chrome.i18n.getAcceptLanguages = async () => ['ja', 'en-GB'];
  await i18n.setLanguage('system');
  assert.equal(i18n.language, 'en');
  assert.equal(i18n.locale, 'en-GB');
  assert.equal(i18n.formatDate('2026-11-23'), '23/11/2026');
  chrome.i18n.getAcceptLanguages = async () => ['ja'];
  await i18n.init();
  assert.equal(i18n.locale, 'en-US');
});

test('new catalogs support manual and preferred-language selection with regional date conventions', async () => {
  for (const [key, locale, date, hint, weekday] of [
    ['bg', 'bg-BG', '23.11.2026\u202fг.', 'ДД.ММ.ГГГГ\u202fг.', 'понеделник'],
    ['hu', 'hu-HU', '2026. 11. 23.', 'ÉÉÉÉ. HH. NN.', 'hétfő'],
    ['pt_PT', 'pt-PT', '23/11/2026', 'DD/MM/AAAA', 'segunda-feira'],
    ['sv', 'sv-SE', '2026-11-23', 'ÅÅÅÅ-MM-DD', 'måndag'],
    ['no', 'no-NO', '23.11.2026', 'DD.MM.ÅÅÅÅ', 'mandag'],
    ['da', 'da-DK', '23.11.2026', 'DD.MM.ÅÅÅÅ', 'mandag'],
    ['fi', 'fi-FI', '23.11.2026', 'PP.KK.VVVV', 'maanantai'],
    ['lt', 'lt-LT', '2026-11-23', 'MMMM-MM-DD', 'pirmadienį'],
    ['lv', 'lv-LV', '23.11.2026', 'DD.MM.GGGG', 'pirmdien'],
    ['et', 'et-EE', '23.11.2026', 'PP.KK.AAAA', 'esmaspäev'],
    ['crh', 'crh-UA', '23.11.2026', 'KK.AA.YYYY', 'bazarertesi']
  ]) {
    const { i18n, data } = storedLanguage('en-US', {}, ['ja', locale]);
    await i18n.init();
    assert.equal(i18n.preference, 'system', key);
    assert.equal(i18n.language, catalogs[key].locale_language.message, key);
    assert.equal(i18n.locale, locale, key);
    assert.equal(i18n.formatDate('2026-11-23'), date, key);
    assert.equal(i18n.datePlaceholder, hint, key);
    assert.equal(i18n.parseDate(date), '2026-11-23', key);
    assert.equal(i18n.firstWeekday, key === 'pt_PT' ? 0 : 1, key);
    assert.ok(i18n.sharedDate('2026-11-23').includes(weekday), key);
    assert.ok(i18n.sharedDate('2026-11-23', true).includes(weekday), key);
    assert.doesNotMatch(i18n.sharedDate('2026-11-23', true), /2026/, key);
    await i18n.setLanguage(key);
    assert.equal(data.interfaceLanguage, key);
    assert.equal(i18n.t('home_screen_title'), catalogs[key].home_screen_title.message);
    const reopened = storedLanguage('en-US', data).i18n;
    await reopened.init();
    assert.equal(reopened.language, i18n.language);
  }
});

test('Bokmål aliases and Portuguese preferences find the bundled regional catalog', async () => {
  for (const [preferred, key, locale] of [['nb', 'no', 'no-NO'], ['nb-NO', 'no', 'nb-NO'],
    ['no-NO', 'no', 'no-NO'], ['pt', 'pt_PT', 'pt-PT'], ['pt-BR', 'pt_PT', 'pt-BR']]) {
    const { i18n } = storedLanguage('en-US', {}, [preferred, 'uk']);
    await i18n.init();
    assert.equal(i18n.t('home_screen_title'), catalogs[key].home_screen_title.message);
    assert.equal(i18n.locale, locale);
  }
});

test('Crimean Tatar calendar labels, sharing and update times use bundled names', async () => {
  const { i18n } = storedLanguage('en-US', { interfaceLanguage: 'crh' });
  await i18n.init();
  const calendar = readCalendars().crh;
  for (let month = 0; month < 12; month++) {
    assert.equal(i18n.dateTimeFormat({ month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, month, 1))),
      calendar.months.long[month]);
  }
  for (let weekday = 0; weekday < 7; weekday++) {
    assert.equal(i18n.dateTimeFormat({ weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + weekday))),
      calendar.weekdays.short[weekday]);
  }
  assert.equal(i18n.sharedDate('2026-11-23'), 'bazarertesi küni, 23 noyabr 2026');
  assert.equal(i18n.sharedDate('2026-11-23', true), 'bazarertesi küni, 23 noyabr');
  assert.equal(i18n.dateTimeFormat({ month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date('2026-11-23T12:00:00Z')),
    'noyabr 2026');
  assert.match(i18n.formatUpdatedAt(new Date(2026, 10, 23, 9, 7).valueOf(), new Date(2026, 10, 24).valueOf()), /noy\./);
  assert.equal(i18n.dateTimeFormat({ dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' })
    .format(new Date('2026-11-19T09:07:00Z')), '19 noyabr 2026, 09:07');
});

test('Crimean Tatar sharing starts with a complete capitalized heading in both templates', () => {
  const { schedule } = setup('crh');
  const address = { city: 'Обухів', queue: '5.2' };
  const day = { date: '2026-11-23', lines: [[[60, 120]]] };
  assert.equal(schedule.toText(address, { id: 'krem' }, day),
    'Elektrik kesintileri bazarertesi küni, 23 noyabr 2026 (Kıyiv vil., Обухів, nevbet 5.2):\n01:00 – 02:00');
  assert.equal(schedule.toText(address, { id: 'krem' }, day, { compact: true }),
    'Elektrik kesintileri bazarertesi küni, 23 noyabr:\n01:00 – 02:00');
});

test('sharing headings start with a complete capitalized phrase in every language and on every weekday', () => {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    const { schedule } = setup(locale.replaceAll('_', '-'));
    for (let day = 22; day <= 28; day++) {
      const date = `2026-11-${day}`;
      for (const compact of [false, true]) {
        const text = schedule.toText({ city: 'Обухів', queue: '5.2' }, { id: 'krem' },
          { date, lines: [[[60, 120]]] }, { compact });
        const header = text.split('\n')[0];
        const firstLetter = header.match(/^\p{L}/u)?.[0];
        assert.ok(firstLetter, `${locale}: heading must start with words, not a date or punctuation`);
        assert.equal(firstLetter, firstLetter.toLocaleUpperCase(catalog.locale_language.message),
          `${locale}: heading must begin with a capital letter`);
        assert.doesNotMatch(header, /\$[A-Z_]+\$/, locale);
        assert.ok(header.endsWith(':'), locale);
        assert.equal(text.split('\n')[1], '01:00 – 02:00', locale);
      }
    }
  }
});

test('sharing phrases integrate dates with native prepositions and inflected forms', () => {
  for (const [locale, full, compact] of [
    ['bg', 'Прекъсвания на тока в понеделник, 23 ноември 2026 г.', 'Прекъсвания на тока в понеделник, 23 ноември'],
    ['crh', 'Elektrik kesintileri bazarertesi küni, 23 noyabr 2026', 'Elektrik kesintileri bazarertesi küni, 23 noyabr'],
    ['cs', 'Výpadky proudu v pondělí 23. listopadu 2026', 'Výpadky proudu v pondělí 23. listopadu'],
    ['et', 'Elektrikatkestused esmaspäeval, 23. novembril 2026', 'Elektrikatkestused esmaspäeval, 23. novembril'],
    ['fi', 'Sähkökatkot maanantaina 23. marraskuuta 2026', 'Sähkökatkot maanantaina 23. marraskuuta'],
    ['hu', 'Áramszünetek 2026. november 23-án, hétfőn', 'Áramszünetek november 23-án, hétfőn'],
    ['lt', 'Elektros atjungimai 2026 m. lapkričio 23 d., pirmadienį', 'Elektros atjungimai lapkričio 23 d., pirmadienį'],
    ['lv', 'Elektrības atslēgumi pirmdien, 2026. gada 23. novembrī', 'Elektrības atslēgumi pirmdien, 23. novembrī'],
    ['pl', 'Wyłączenia prądu w poniedziałek, 23 listopada 2026', 'Wyłączenia prądu w poniedziałek, 23 listopada'],
    ['pt-PT', 'Cortes de eletricidade na segunda-feira, 23 de novembro de 2026', 'Cortes de eletricidade na segunda-feira, 23 de novembro'],
    ['ro', 'Întreruperi de curent luni, 23 noiembrie 2026', 'Întreruperi de curent luni, 23 noiembrie'],
    ['sk', 'Výpadky prúdu v pondelok 23. novembra 2026', 'Výpadky prúdu v pondelok 23. novembra']
  ]) {
    const { schedule } = setup(locale);
    const address = { city: 'Обухів', queue: '5.2' };
    const day = { date: '2026-11-23', lines: [[[60, 120]]] };
    assert.ok(schedule.toText(address, { id: 'krem' }, day).startsWith(full + ' ('), locale);
    assert.equal(schedule.toText(address, { id: 'krem' }, day, { compact: true }), compact + ':\n01:00 – 02:00', locale);
  }
});

test('Polish weekdays use the correct preposition and accusative', () => {
  const { schedule } = setup('pl');
  for (const [day, weekday] of [[22, 'w niedzielę'], [23, 'w poniedziałek'], [24, 'we wtorek'],
    [25, 'w środę'], [26, 'w czwartek'], [27, 'w piątek'], [28, 'w sobotę']]) {
    for (const compact of [false, true]) {
      const text = schedule.toText({ city: 'Обухів', queue: '5.2' }, { id: 'krem' },
        { date: `2026-11-${day}`, lines: [[]] }, { compact });
      assert.ok(text.startsWith(`Wyłączenia prądu ${weekday}, `));
    }
  }
});

test('Portuguese weekdays use gendered prepositions', () => {
  const { i18n } = setup('pt-PT');
  for (const [day, weekday] of [[22, 'no domingo'], [23, 'na segunda-feira'], [24, 'na terça-feira'],
    [25, 'na quarta-feira'], [26, 'na quinta-feira'], [27, 'na sexta-feira'], [28, 'no sábado']]) {
    for (const compact of [false, true]) assert.ok(i18n.sharedDate(`2026-11-${day}`, compact).startsWith(weekday + ','));
  }
});

test('sharing month forms cover all months without changing calendar names or date entry', () => {
  for (const [locale, forms, calendarName] of [
    ['et', ['jaanuaril', 'veebruaril', 'märtsil', 'aprillil', 'mail', 'juunil', 'juulil', 'augustil', 'septembril', 'oktoobril', 'novembril', 'detsembril'], 'november'],
    ['lv', ['janvārī', 'februārī', 'martā', 'aprīlī', 'maijā', 'jūnijā', 'jūlijā', 'augustā', 'septembrī', 'oktobrī', 'novembrī', 'decembrī'], 'novembris']
  ]) {
    const { i18n } = setup(locale);
    for (let month = 1; month <= 12; month++) {
      const date = `2026-${String(month).padStart(2, '0')}-23`;
      for (const compact of [false, true]) assert.ok(i18n.sharedDate(date, compact).includes(forms[month - 1]));
      assert.equal(i18n.parseDate(i18n.formatDate(date)), date);
    }
    assert.equal(i18n.dateTimeFormat({ month: 'long', timeZone: 'UTC' }).format(new Date('2026-11-23T12:00:00Z')), calendarName);
  }
});

test('Hungarian dates inflect every day number, including the first day and vowel harmony', () => {
  const { i18n } = setup('hu');
  const days = ['1-jén', '2-án', '3-án', '4-én', '5-én', '6-án', '7-én', '8-án', '9-én', '10-én',
    '11-én', '12-én', '13-án', '14-én', '15-én', '16-án', '17-én', '18-án', '19-én', '20-án',
    '21-én', '22-én', '23-án', '24-én', '25-én', '26-án', '27-én', '28-án', '29-én', '30-án', '31-én'];
  for (let day = 1; day <= 31; day++) {
    const date = `2026-12-${String(day).padStart(2, '0')}`;
    for (const compact of [false, true]) assert.ok(i18n.sharedDate(date, compact).includes(days[day - 1] + ','));
    assert.equal(i18n.parseDate(i18n.formatDate(date)), date);
  }
});

test('manual language persists and updates formatting, sharing and literal placeholders', async () => {
  const { i18n, data } = storedLanguage('uk');
  await i18n.init();
  assert.equal(i18n.preference, 'system');
  await i18n.setLanguage('en');
  assert.equal(data.interfaceLanguage, 'en');
  assert.equal(i18n.language, 'en');
  assert.equal(i18n.locale, 'en-US');
  assert.equal(i18n.formatDate('2026-11-23'), '11/23/2026');
  assert.match(i18n.sharedDate('2026-11-23'), /Monday, November 23, 2026/);
  assert.equal(i18n.t('schedule_share_address_accessible_label', ['11/23/2026', 'Street $1, $DATE$']),
    'Share schedule for 11/23/2026: Street $1, $DATE$');
  const reopened = storedLanguage('uk', data).i18n;
  await reopened.init();
  assert.equal(reopened.language, 'en');
  await reopened.setLanguage('system');
  assert.equal(reopened.language, 'uk');
  assert.equal(reopened.formatDate('2026-11-23'), '23.11.2026');
});

test('manual selections preserve matching browser regions and override a different language', async () => {
  for (const [browser, selection, expected] of [['en-GB', 'en', 'en-GB'], ['en-US', 'uk', 'uk-UA'],
    ['zz-ZZ', 'uk', 'uk-UA'], ['zz-ZZ', 'system', 'en-US']]) {
    const { i18n } = storedLanguage(browser, { interfaceLanguage: selection });
    await i18n.init();
    assert.equal(i18n.locale, expected);
  }
});

test('unsupported saved languages fall back to browser selection and failed saves keep current language', async () => {
  for (const value of ['unknown', '__proto__', null, 42]) {
    const { i18n } = storedLanguage('uk', { interfaceLanguage: value });
    await i18n.init();
    assert.equal(i18n.preference, 'system');
    assert.equal(i18n.language, 'uk');
  }
  const p = storedLanguage('uk', { interfaceLanguage: 'uk' });
  await p.i18n.init();
  await assert.rejects(p.i18n.setLanguage('unknown'), /Unsupported/);
  p.failSave();
  await assert.rejects(p.i18n.setLanguage('en'), /Storage unavailable/);
  assert.equal(p.i18n.language, 'uk');
  assert.equal(p.i18n.preference, 'uk');
  assert.equal(p.data.interfaceLanguage, 'uk');
});


test('European catalogs use regional dates, Mondays and localized sharing', async () => {
  for (const [language, locale, date, hint, weekday] of [
    ['de', 'de-DE', '23.11.2026', 'TT.MM.JJJJ', 'Montag'],
    ['fr', 'fr-FR', '23/11/2026', 'JJ/MM/AAAA', 'lundi'],
    ['es', 'es-ES', '23/11/2026', 'DD/MM/AAAA', 'lunes'],
    ['it', 'it-IT', '23/11/2026', 'GG/MM/AAAA', 'lunedì'],
    ['pl', 'pl-PL', '23.11.2026', 'DD.MM.RRRR', 'poniedziałek'],
    ['cs', 'cs-CZ', '23. 11. 2026', 'DD. MM. RRRR', 'pondělí'],
    ['ro', 'ro-RO', '23.11.2026', 'ZZ.LL.AAAA', 'luni'],
    ['sk', 'sk-SK', '23. 11. 2026', 'DD. MM. RRRR', 'pondelok'],
    ['nl', 'nl-NL', '23-11-2026', 'DD-MM-JJJJ', 'maandag']
  ]) {
    const automatic = setup(language).i18n;
    assert.equal(automatic.language, language);
    assert.equal(automatic.locale, locale);
    assert.equal(automatic.firstWeekday, 1);
    assert.equal(automatic.formatDate('2026-11-23'), date);
    assert.equal(automatic.datePlaceholder, hint);
    assert.ok(automatic.sharedDate('2026-11-23').includes(weekday));
    const { i18n, data } = storedLanguage('uk');
    await i18n.setLanguage(language);
    assert.equal(data.interfaceLanguage, language);
    assert.equal(i18n.locale, locale);
    assert.equal(i18n.parseDate(date), '2026-11-23');
  }
});

test('matching browser regions override European catalog defaults', async () => {
  for (const [language, browser] of [['de', 'de-CH'], ['fr', 'fr-CA'], ['es', 'es-MX'], ['it', 'it-CH'], ['pl', 'pl-PL'],
    ['cs', 'cs-CZ'], ['ro', 'ro-MD'], ['sk', 'sk-SK'], ['nl', 'nl-BE']]) {
    const { i18n } = storedLanguage(browser);
    await i18n.setLanguage(language);
    assert.equal(i18n.locale, browser);
    const expected = new Intl.DateTimeFormat(browser, {
      day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC', calendar: 'gregory', numberingSystem: 'latn'
    }).format(new Date('2026-11-23T12:00:00Z'));
    assert.equal(i18n.formatDate('2026-11-23'), expected);
    assert.equal(i18n.parseDate(expected), '2026-11-23');
    const regional = new Intl.Locale(browser);
    const week = regional.getWeekInfo?.() || regional.weekInfo;
    assert.equal(i18n.firstWeekday, week.firstDay % 7);
  }
});

test('address update times use the current locale and show a date and year only when needed', () => {
  const now = new Date(2026, 10, 29, 16, 45).valueOf();
  for (const language of ['uk', 'en-US', 'en-GB', 'de', 'es', 'fr', 'it', 'pl', 'cs', 'ro', 'sk', 'nl']) {
    const { i18n } = setup(language);
    for (const [date, options] of [
      [new Date(2026, 10, 29, 9, 7), {}],
      [new Date(2026, 10, 12, 9, 7), { day: 'numeric', month: 'short' }],
      [new Date(2025, 10, 12, 9, 7), { day: 'numeric', month: 'short', year: 'numeric' }]
    ]) {
      const expected = new Intl.DateTimeFormat(i18n.locale, { hour: '2-digit', minute: '2-digit', ...options }).format(date);
      assert.equal(i18n.formatUpdatedAt(date.valueOf(), now), expected, language);
    }
    for (const invalid of [undefined, null, NaN, -1, Infinity, 9e15]) assert.equal(i18n.formatUpdatedAt(invalid, now), '');
    const newYear = new Date(2027, 0, 1, 0, 1).valueOf();
    assert.match(i18n.formatUpdatedAt(new Date(2026, 11, 31, 23, 59).valueOf(), newYear), /2026/);
  }
});
