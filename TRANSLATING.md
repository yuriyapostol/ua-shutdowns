# Translating UA Shutdowns

**English** · [Українська](TRANSLATING.uk.md)

Interface and Chrome Web Store translations can grow independently of the documentation. Documentation and GitHub release notes are maintained in English and Ukrainian only.

## Add an interface language

1. Copy `_locales/uk/messages.json` to `_locales/<locale>/messages.json`. Normally use a [Chrome-supported locale directory](https://developer.chrome.com/docs/extensions/reference/api/i18n), such as `pl` or `pt_BR`. See the exceptions below for languages Chrome or `Intl` does not support.
2. Translate `message` values. The Ukrainian catalog is the primary source for meaning and terminology; use English as a secondary reference. Check new and existing translations against the Ukrainian interface, including errors, archives and shared schedule text. Keep keys and placeholder names unchanged. Translate each `description` into the catalog's language too, so native speakers can understand where the text appears, what its placeholders mean and which constraints matter. Preserve technical identifiers and placeholder names inside these explanations. Keep existing descriptions in the catalog's language up to date when changing a message.
3. Set the locale metadata described below. No JavaScript or language registration list needs updating.
4. Run `node scripts/check-locales.cjs --write` to regenerate `i18n-catalogs.js`, then `node scripts/check-locales.cjs` and `npm test`. Commit the generated bundle with the catalog. The settings selector discovers languages from this bundle.
5. Reload the unpacked extension and select the new language in Settings and also check automatic selection with the target language in Chrome's preferred languages, including after an unsupported language. Check date entry, calendar navigation, long labels and sharing text.

Users can choose any bundled language in Settings. The default “Same as browser” option selects the first supported preferred language returned by `chrome.i18n.getAcceptLanguages()`, trying the regional catalog before the base language for each preference. If no preferred language has a translation but the list contains Russian (`ru`, including regional variants), it selects Ukrainian with `uk-UA` date formatting. This fallback is applied after the entire list, so `ru, en` selects English. It does not save a manual choice, add a Russian catalog or override an explicit language selection. Otherwise, or if the API fails, it uses Chrome's interface-language catalog resolution. Missing messages fall back to `manifest.json`'s `default_locale`, currently English. Our checks require complete catalogs before publication so users do not see an accidentally mixed interface.

If a base language has just one regional catalog, automatic selection uses that catalog too: `pt` and `pt-BR` can select `pt_PT`, preserving the preferred region for dates. Norwegian Bokmål uses Chrome's `no` directory and also matches `nb` preferences. Nynorsk (`nn`) is a different language and is not mapped to Bokmål.

### Keys and translator context

Use descriptive `snake_case` keys grouped by feature and purpose, for example `schedule_share_copy_error`, `address_form_city_placeholder` or `date_calendar_next_month_action`. Dots and nested message groups are not supported by Chrome's native catalog format. Keep keys stable when rewording a message.

The catalog is standard [Chrome messages.json](https://developer.chrome.com/docs/extensions/how-to/ui/localization-message-formats):

```json
{
  "schedule_share_address_accessible_label": {
    "message": "Share schedule for $DATE$: $ADDRESS$",
    "description": "Accessible label for sharing a particular address's schedule on a selected date.",
    "placeholders": {
      "date": { "content": "$1", "example": "11/23/2026" },
      "address": { "content": "$2", "example": "Київ, Хрещатик, 4" }
    }
  }
}
```

- `message`: translated text shown to the user.
- `description`: context for translators, not displayed in the interface. Validation rejects English descriptions copied verbatim into non-English catalogs; review the meaning and language of other descriptions manually.
- `placeholders`: named dynamic values. Preserve their `content` (`$1`, `$2`, etc.); examples show what values look like. You may reorder named placeholders in the translated sentence. Keep every placeholder definition, even when a language's message does not use all of them.

Do not translate stored address values or address examples. Users must enter addresses in Ukrainian, as on the DTEK website, even when the interface is in another language; otherwise, the address will not be found. Keep this requirement explicit when translating `address_form_language_hint`. “Group” means the DTEK outage queue identifier (for example, 5.2), not a waiting line. “Line” means a building's electricity supply line.

Keep descriptions and placeholder examples in source catalogs. The generated runtime bundle and release package omit this translator metadata. Release packaging also compacts locale JSON files, preserving all messages, placeholder contents and language directories. Use `node scripts/extension-package.cjs --stage /tmp/ua-shutdowns-release` with an empty directory outside the project to prepare the release files locally.

### Locale metadata and dates

The home title (`home_screen_title`) and date shortcuts form a single phrase: title + `date_shortcuts_sentence_prefix` + `date_shortcut_today`, `date_shortcut_tomorrow` + `date_shortcuts_sentence_join` + `date_shortcut_other`. Read the result as a whole, such as “Power outage schedule for today, tomorrow or another date”. Do not insert a separate “Date:” label or repeat the title. Inflect the button labels to fit the phrase. The prefix may be an empty string when no connecting word is needed; explain that choice in its translated `description`. This exception applies only to `date_shortcuts_sentence_prefix`; buttons and other messages must remain nonempty. Preserve any spaces needed between the fragments. Tests check the composed phrase and all three actions in every language.

These entries configure the locale instead of displaying a sentence:

| Key | Example | Meaning |
| --- | --- | --- |
| `locale_native_name` | `Português (Brasil)` | Language name in its own language for the settings selector |
| `locale_language` | `pt-BR` | BCP 47 tag matching the catalog directory (`pt_BR`) |
| `locale_format` | `pt-BR` | Default date/calendar locale for this translation |
| `locale_week_first_day` | `1` | Fallback first weekday: Sunday = 0, Monday = 1, through Saturday = 6 |
| `locale_date_day_token` | `DD` | Day abbreviation in the date format hint |
| `locale_date_month_token` | `MM` | Month abbreviation in the date format hint |
| `locale_date_year_token` | `YYYY` | Four-digit year abbreviation in the date format hint |

Date formats and calendar weeks must follow the user’s locale, including its regional settings: date component order and separators, month and weekday names, and the first day of the week. Do not hardcode one date format or a Monday/Sunday week start for every locale. For example, `en-US` uses `MM/DD/YYYY` and Sunday, while `en-GB` uses `DD/MM/YYYY` and Monday. When checking a translation, verify date input, calendar headings and weekday order, and dates in shared schedules. Automatic selection uses the selected preferred language's regional variant. For manual choices or when no preferred language matches, Chrome's interface region controls these settings if its language matches the selected catalog. Otherwise `locale_format` is used. Date entry uses Gregorian dates and ASCII digits; dates in storage always use `YYYY-MM-DD`, and outage days are determined in the Kyiv timezone.

`schedule_share_date_text` normally uses `$FULL_DATE$`, formatted automatically for the locale. If the language needs a custom grammatical date, use `$WEEKDAY$`, `$DAY$`, `$MONTH$` and `$YEAR$`. In that case translate `schedule_share_weekday_0` through `_6` for the sentence, starting with Sunday. Ukrainian uses these to preserve phrases such as “у вівторок”. Month names are supplied by `Intl` in a full date context.

`schedule_share_short_date_text` uses the same placeholders, but its `$FULL_DATE$` omits the year. Keep `$YEAR$` defined for catalog consistency without using it in the short message. Keep the terminology and grammatical date phrasing of `schedule_share_short_text_header` consistent with the full template, omitting the place and outage group. Check both templates with actual dates, not just the isolated message strings.

Start the sharing text with a natural phrase that immediately identifies power outages. Put the outage topic first where that order is natural in the language, and integrate the date grammatically into the sentence. Do not replace agreement with a mechanical “heading — date” construction. Start the phrase with a capital letter in languages that use letter case, but do not capitalize all dates globally: lowercase weekdays can be correct within a sentence. Check all seven weekdays in both templates.

`Intl` does not always supply the grammatical form needed in a sentence. Use `schedule_share_weekday_0` through `_6` for inflection and prepositions, such as Polish “w środę” or Portuguese “na segunda-feira”. If month forms are needed, add the complete `schedule_share_month_1` through `_12` group; for inflected day numbers, add `schedule_share_day_1` through `_31`. These optional standard `messages.json` entries need translated `description` fields and cannot contain placeholders. They replace only `$MONTH$` or `$DAY$` in sharing text, without changing calendar names or date entry. Examples include Estonian “novembril”, Latvian “novembrī” and Hungarian “1-jén” and “23-án”. Other languages retain the values from `Intl`. Validation requires the full group of 12 or 31 entries and rejects unknown extra keys. Check all months and day numbers, and ensure the short template omits the year.

`dtek_region_<id>_name` and `dtek_operator_<id>_name` are display names. `dtek_region_<id>_short` is the region name used in shared text.

### Languages without native browser support

The documented locales allowed by store-description automation are defined in `scripts/chrome-locales.cjs`, with a link to Google’s locale documentation. Update it when Google adds support. An interface-only locale cannot be `default_locale` or have a `store/<locale>` directory: validation and store synchronization reject it before browser edits. Screenshots for such a locale require a separate preview directory, for example `npm run store:screenshots -- --languages crh --output /tmp/ua-shutdowns-previews`.

Crimean Tatar uses `_locales/crh/messages.json` and the Latin alphabet. The release ZIP retains `_locales/crh/messages.json` to declare the translation, alongside every other interface catalog. All catalogs and fallback calendars are also embedded in `i18n-catalogs.js` for manual and preferred-language selection. The extension’s selector includes Crimean Tatar. Google controls the public store’s Languages field; whether it recognizes `crh` must be verified after uploading the package to a draft, not inferred from description-localization support. Chrome's extension-management name and description still follow its native locale resolution. Do not create a `store/crh` listing: Chrome Web Store does not currently support that locale.

When `Intl.DateTimeFormat` does not support a language, add `calendar.json` next to its messages, following `_locales/crh/calendar.json`. It contains a supported `locale` for date order and punctuation, a `numericSeparator`, a `dateTimeSeparator` between date and time, and `months` and `weekdays` arrays with both `long` and `short` names. The `months` array is indexed from January. The `weekdays` indices match JavaScript `Date.getDay()` / `getUTCDay()`: `0` is Sunday, `1` is Monday, through `6` for Saturday. These indices look up names; they do not define the calendar column order. The first displayed weekday is selected separately from regional `Intl` data or the fallback `locale_week_first_day`; for `crh-UA` it is Monday (`1`). Do not reorder the arrays to match the displayed columns. Translate the file's `description` and retain the vocabulary `source`. The fallback uses these names in the calendar, accessible date labels, shared schedules and update times. Other languages continue to use their native `Intl` data. Keep `locale_format` set to the actual translation's locale, such as `crh-UA`.

Run the catalog generator again after changing either file. Validation requires 12 month names and 7 weekday names for each width, and requires calendar data for locales unsupported by `Intl`. Check leap days, date entry, the first weekday, month navigation, full and short sharing templates, and long labels in the browser. `npm run test:browser` covers these screens for the added languages; use `CHROME_PATH` if the installed Chrome executable is needed.

## Add a Chrome Web Store language

Do not add a separate interface-language inventory to store descriptions. Include significant language-support changes in the relevant release highlights.

1. Add the corresponding interface catalog first so Chrome Web Store can offer that locale.
2. Copy `store/uk/description.txt` to `store/<locale>/description.txt` and translate it. Keep it plain text so it can be pasted into the store without Markdown conversion. Keep the DTEK coverage and privacy explanation accurate.
3. The localized name and short summary come from `extension_name` and `extension_description` in the interface catalog, referenced by the manifest. Chrome limits them to 75 and 132 characters respectively.
4. After uploading the localized extension ZIP, select the language on the Developer Dashboard's Store listing tab and paste the detailed description. Add localized screenshots there if available. Repository files are not uploaded to the listing automatically.

See [Google's listing localization guide](https://developer.chrome.com/docs/webstore/cws-dashboard-listing). Store translations are optional for a newly added interface language; the validator checks any store languages that are present. Link new store translations to one of the two maintained documentation languages; do not promise documentation in a language that does not exist.

## Documentation and releases

- English: `README.md`, `CHANGELOG.md`, `TRANSLATING.md`.
- Ukrainian: `README.uk.md`, `CHANGELOG.uk.md`, `TRANSLATING.uk.md`.
- Add each version to both changelogs. GitHub Actions combines all versions since the preceding published stable GitHub release into one description, Ukrainian first and English second. It stops if a required version, translation or nonempty entry is missing. Intermediate versions without a published release are included.
- Additional interface languages do not require additional README files, changelogs or GitHub release translations.
- Within a version, describe the final result rather than the sequence of implementation and corrections. Include fixes limited to newly added languages in the language-addition entry. If existing languages also changed, summarize the broader improvements without listing intermediate fixes.

Run `python3 tests/release-notes.test.py` to check the release notes builder.
