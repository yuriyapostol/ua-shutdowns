# UA Shutdowns — DTEK power outage schedules

**English** · [Українською](README.uk.md)

Power outage schedules for your addresses. A Google Chrome extension that makes it easier to get, view and share schedules from DTEK websites.

## Features

- Open the power outage schedule on the DTEK website and fill in your address automatically.
- Track changes to outage groups and schedules for multiple addresses at the same time.
- Automatically refresh schedules at the configured interval.
- Save received schedules and view them by date, without an internet connection.
- Copy a schedule or transfer it to your phone using a QR code.
- Optionally close popups on DTEK websites that obstruct the schedule.

## Supported regions

Only schedules from the following DTEK regional websites are supported:

| Region | Schedule website |
| --- | --- |
| Kyiv | [Kyiv Grids](https://www.dtek-kem.com.ua/ua/shutdowns) |
| Kyiv region | [Kyiv Regional Grids](https://www.dtek-krem.com.ua/ua/shutdowns) |
| Dnipropetrovsk region | [Dnipro Grids](https://www.dtek-dnem.com.ua/ua/shutdowns) |
| Odesa region | [Odesa Grids](https://www.dtek-oem.com.ua/ua/shutdowns) |
| Donetsk region | [Donetsk Grids](https://www.dtek-dem.com.ua/ua/shutdowns) |

Power outage schedules from other companies are not currently supported. We are considering adding them in the future.

## Installation

Requires **Google Chrome 127 or later**.

### From the Chrome Web Store

Install the extension from the Chrome Web Store:

1. Open the [Chrome Web Store](https://chromewebstore.google.com/) in Google Chrome and search for **UA Shutdowns**.
2. Open the extension page and click **Add to Chrome**.
3. Confirm installation in the browser dialog.
4. Pin UA Shutdowns to the Chrome extensions toolbar for easy access.

This method does not require downloading an archive or enabling Developer mode. See [Google's extension installation guide](https://support.google.com/chrome_webstore/answer/2664769?hl=en).

### From an archive

For manual installation and testing, use the GitHub release archive:

1. Download the extension ZIP `ua-shutdowns-<version>.zip` from the [latest release](https://github.com/yuriyapostol/ua-shutdowns/releases/latest) and extract it to a separate folder.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.
4. Pin UA Shutdowns to the Chrome extensions toolbar for easy access.

## How to use

### Add an address and get a schedule

1. Open the extension and click **Add address**. If the active tab already shows a DTEK schedule, the form is prefilled from that page.
2. Select a regional operator. If its website is not open, the extension offers to open it: another regional DTEK tab is reused, while an unrelated website stays open in its own tab.
3. Enter the locality, street and building in Ukrainian. As you fill in the form, the address is also entered on the open website for that region.
4. Save the address. The extension reads the outage group and schedule from the ready page without reloading it. If the address is not yet selected on the page, the extension opens its schedule automatically. After saving, the address list stays open. Card borders highlight only on hover.

Entered fields are kept as a draft while navigating to the website. Editing a saved address does not import values from the open page.

You can add multiple addresses.

Enter addresses in Ukrainian, as they appear on the DTEK website, regardless of the interface language. Otherwise, the address will not be found. For example: city — `Київ`, street — `Хрещатик`, building — `4`.

### Edit an address

Click the three-dot button next to an address and choose **Edit**. Make your changes and click **Save**.

The same menu contains **Move up**, **Move down** and **Delete**. Moving an address changes its saved order within its region. Unavailable directions are hidden: the first address has no Move up action, the last has no Move down action, and a region with one address has neither.

Changes to case, spaces, or adding/removing a street or locality type save directly, keeping the group and schedules. For example, `17 А` → `17 а`.

For other changes, the extension shows **Before / After** and asks you to choose:

- **Correcting the address** — keep its history.
- **This is a different place** — start a new history while keeping previous group archives.

Changing a type (street → lane, city → village), a building letter or a digit may mean a different place. Edits synchronize with the open regional DTEK page. Saving waits for field loading to finish, then reads the group and schedule when the page matches the saved address. If the current regional page cannot provide the data, a fresh update is started. Otherwise, open the relevant regional website to verify the group.

An animated indicator replaces the refresh icon during manual and automatic updates. The save button also shows it while fields load or the address is being saved.

### View schedules by date

On the home screen, choose today, tomorrow or another date using the arrows or calendar. Schedules for buildings with two supply lines are displayed separately.

In Settings, choose from 22 interface languages or **Same as browser** (the default). Languages: Ukrainian, English, German, French, Spanish, Italian, Polish, Czech, Romanian, Slovak, Dutch, Bulgarian, Hungarian, Portuguese (Portugal), Swedish, Norwegian Bokmål, Danish, Finnish, Lithuanian, Latvian, Estonian and Crimean Tatar (Latin script). The automatic option selects the first supported language from Chrome's preferred languages, trying each regional variant before its base language. If none match but Russian is among the preferred languages, it uses Ukrainian. Otherwise it uses Chrome's interface language, then English. Changes are saved and applied immediately, including shared schedule text. Date formats and calendar weeks follow the user’s locale, including its regional settings: date component order and separators, month and weekday names, and the first day of the week. For example, US English uses `MM/DD/YYYY` and weeks starting on Sunday; British English uses `DD/MM/YYYY` and weeks starting on Monday. Automatic selection preserves the selected preferred language’s regional settings. For a manual choice, Chrome’s interface region is preserved when its language matches the translation. Otherwise the translation’s default locale is used. Outage dates always refer to the time in Kyiv.

The extension receives data from open DTEK schedule pages. To update an address’s schedule, click the refresh icon or timestamp at the bottom of its card and wait for the website to load the data. This shows the latest loading time from the saved outage-group records, independent of the selected day, with a date for earlier days and a year when different from the current year. If no update time is known, the button shows “Not updated”. Only previously saved schedules are available offline.

When you open a regional DTEK website directly, the extension fills the first saved address for that region, following the address list order. Clicking an address for viewing opens it in the current document without changing the saved order or the next automatic fill. A normal page reload fills the region’s first address again. An explicit schedule refresh opens its requested address once. If the region has no saved addresses, nothing is filled automatically.

To view an address on the DTEK website, click its street and building row. The extension prefers that address’s tab, then a tab for the same regional operator, then another DTEK tab; if none are open, it creates one. The tab is activated for viewing. If the address already matches, the page and fields are left as they are. Otherwise, only the first different component and its dependent fields are selected: building; street and building; or locality, street and building. A different regional operator opens its own page. Once viewing starts, the extension popup closes; if opening the address fails, it stays open with an error message. Use the refresh icon to update that particular address; a normal page reload fills the region’s first address.

Click a locality to show it on the website: matching localities leave the fields unchanged; otherwise, only the locality is selected, without a street or building. Click a regional operator heading to open its page without entering an address. These actions also activate the tab and close the extension popup after successful opening.

**Schedule not received** or **Schedule not saved** means there is no data for the selected date. It does not mean there will be no outages.

### Automatic refresh

Automatic refresh is enabled after installation with a **30-minute** interval. Change the interval (1–1440 minutes) or disable it in **Settings**. Each address’s interval starts at its latest update, including a manual update. After browser startup or re-enabling the extension, an overdue refresh is scheduled at least one minute later.

After a schedule retrieval failure, the extension retries after one minute, up to three attempts per address in a cycle. After the third failure, the next cycle starts after the configured interval with a fresh counter. A successful update, including a manual update, resets the counter and resumes the normal interval. Failed attempts do not change the last successful update time. Building selection accounts for spacing and lookalike Latin and Ukrainian letters, but never substitutes a different number, letter, or suffix.

If DTEK successfully loads a list without the requested locality, street, or building, a notice appears below the address card and its corresponding form field. This is not a request failure: minute retries are skipped, and the address is checked again at the normal interval or manually. Saved schedules remain available.

An open tab showing the exact address is used first, then another address’s page in the same DTEK region. Only when neither exists is a tab for another DTEK region reused. If no DTEK schedule tabs are open, the extension creates a temporary background tab without selecting it and closes it after the refresh finishes. A temporary tab is also used when the existing page cannot serve this copy: its content script is unavailable or another installed copy controls it. If you visit that tab even once, it stays open. Unrelated websites and tab focus are left alone; existing tabs keep the last loaded address and region afterwards. Each address loads a fresh document, as with manual refresh.

Tabs unloaded from memory (`discarded`) are reloaded in the background without changing focus. Frozen tabs are reloaded to try to wake them. If a tab cannot be woken or background tab creation is blocked, a notice with an **Open** button appears below the affected address. The button opens and selects the DTEK page and retrieves the schedule for that address again. If the site cannot work in the background, the same retry limit applies. Manual address input stops the current refresh; another refresh is allowed after 30 seconds without input or after switching away from that tab. Chrome must be running; computer sleep or suspended tabs may delay updates.

### Archives and deletion

Schedules are kept for **365 days** by default. Change the retention period in days in **Settings**. Older schedule dates and their links in address histories are removed when stored schedules are read or saved; changing the period applies immediately. Under **Settings → Schedule archives**, cards are grouped by region. The locality and outage group share one line, with current linked addresses below, one per line. Long names are truncated; hover to see the full text. Saved day count and total record count, including different versions, are shown separately. Archives belong to localities and outage groups; displayed streets and buildings come from the current address list and are not stored in archive records. Use the trash icon to delete an archive, with confirmation.

To delete an address, choose **Delete** from its three-dot menu on the home screen and confirm. The editing screen has no delete button. Its street and building are removed; group archives remain. For a new or re-added address, saved schedules appear after its group is confirmed on the website. Each date shows the version with the latest received timestamp; if all versions lack timestamps, the last entry in the list is used. Timestamp ties also use the last entry. Previous versions remain in the archive.

Storage schema 2 keeps only address/date links to an `archiveId` in `histories`, without a reference to a specific schedule version. This preserves the history of previous address groups and regions; the latest version is selected from the linked archive. Schema 1 is not converted automatically.

Delete an archive separately in Settings, with confirmation. This also removes its schedules from every linked address's history.

### Share a schedule

Click **Share schedule** next to an address. On the sharing screen, copy the text or scan the QR code with your phone camera.

Below the copy button, arrow buttons switch templates: left for the previous template, right for the next. An unavailable arrow is hidden. Sharing starts with the full template, which includes the year, locality, region and outage group. The compact template contains only the weekday, date without the year, and outage intervals. Multiple supply lines remain separate.

You can edit the text before copying it. Edits to each template are preserved when switching while the sharing screen is open. Copying and the QR code use the current text; the saved schedule remains unchanged.

### Close popups

In **Settings**, enable automatic closing of popups on DTEK websites. If a popup appears while the extension is open, a yellow notice on the current screen lets you **Close** once or select the checkbox for automatic closing. After choosing **Do not enable**, the checkbox stays hidden for a month; the setting remains available at any time.

## Privacy and stored data

[Full privacy policy](PRIVACY.md) · [Chrome Web Store privacy submission notes](store/privacy-practices.md)

Addresses, settings and schedule history are stored only locally in your browser. The extension does not send this data to the developer and does not use analytics or tracking.

To retrieve a schedule, the selected address is entered into the form on the relevant DTEK website and processed by that website. Schedules are shared only when you choose to do so; QR codes are generated locally without sending their content to external services.

Group archives contain no streets or buildings. Uninstalling the extension clears all its stored data; separate backup files on disk remain.

## Updates and help

The information button before Settings opens Help with brief instructions, the extension version, developer details and links to the full documentation.

If you installed the extension from an archive, download the new release ZIP and replace the files in the installation folder. Click the extension's reload button at `chrome://extensions`. When you enter an address form, the extension checks the open regional DTEK page. If the page has lost its connection to the extension, that same tab reloads automatically while preserving the form fields. Responsive pages are not reloaded. You can also reload the DTEK page manually.

If an address appears under **Select a regional operator**, edit it, select a region and save it.

[Chrome Web Store](https://chromewebstore.google.com/) · [GitHub releases](https://github.com/yuriyapostol/ua-shutdowns/releases) · [Changelog](CHANGELOG.md) · [Report a problem](https://github.com/yuriyapostol/ua-shutdowns/issues)

## License

This project is licensed under the [MIT License](LICENSE). Copyright (c) 2026 Yuriy Apostol.

Third-party components retain their own licenses: [qrcode-generator — MIT](vendor/qrcode-generator/LICENSE), [fonts — Apache-2.0](fonts/LICENSE.txt).

## For developers

To install from source, select the repository folder in the **Load unpacked** step.

The extension runs directly from source without a bundler or framework. The main boundaries are:

| Location | Responsibility |
| --- | --- |
| `popup.js` | Screen navigation, address form lifecycle and coordinating UI components |
| `ui/` | Address list/menu, calendar, sharing, settings, archives and DTEK notices; each factory owns its component state |
| `popup.css`, `styles/` | Stylesheet entry point, theme tokens, shared controls and component styles |
| `address-*.js`, `dtek-schedule.js` | Address identity, storage, navigation and schedule data |
| `background.js`, `auto-refresh.js` | Browser events and automatic refresh jobs |
| `dtek-content-script.js`, `page-ownership.js` | DTEK page integration and coordination between installed copies |
| `scripts/`, `tests/` | Development tools, package discovery and regression checks |

Load UI factories before `popup.js` in `popup.html`. Share actions through explicit callbacks; keep component state private and persistent data in the storage service. Keep DTEK page access in content scripts and tab operations in the background/navigation services.

Define shared colors, fonts and common radii in `styles/theme.css`. Keep component rules in their own stylesheets and preserve import order in `popup.css`. Asset URLs are relative to each stylesheet. Static appearance belongs in CSS; JavaScript sets only measured positions and sizes.

`npm run check` parses JavaScript, verifies vendored modules and runs the unit/integration checks, including localization and package asset references. Browser scenarios use isolated in-memory storage and a fake clipboard:

```sh
npx playwright install chromium
npm run test:browser
```

Set `CHROME_PATH` to use an existing Chrome/Chromium executable. CI runs both check commands. Release packaging discovers runtime files in the root and asset directories through `scripts/extension-package.cjs`; new UI modules and nested stylesheet assets are checked before packaging.

QR codes use [qrcode-generator v3.4.0](https://github.com/yuriyapostol/qrcode-generator/tree/v3.4.0), declared in `package.json`. Required modules are committed in `vendor/`, so installing the extension needs no npm or build step.

Development checks:

```sh
npm ci --ignore-scripts
npm run check
```

To update the library, replace `<version>` with its version number:

```sh
npm install --ignore-scripts --save-exact "qrcode-generator@github:yuriyapostol/qrcode-generator#v<version>"
npm run vendor:sync
npm run vendor:check
npm test
```

Commit `package.json`, `package-lock.json` and `vendor/` changes together. CI verifies that the local modules match the locked dependency.

To prepare a new release, update the version in `manifest.json`, add matching entries to both changelogs and publish the tag `v<version>`. GitHub Actions runs the checks and creates a Release with an extension ZIP, a separate store-materials ZIP and bilingual release notes (Ukrainian first). Notes include every changelog version after the preceding published stable GitHub release, even if intermediate versions were committed without being released. For example, 0.8.1 after 0.7.3 includes both 0.8.1 and 0.8.0. Store descriptions, screenshots and Privacy practices must be updated separately in the Chrome Web Store dashboard; this workflow does not publish to the store. See [store instructions](store/README.md).

To add interface or Chrome Web Store languages, see the [translation guide](TRANSLATING.md). Catalogs include translator context and named placeholders; checks automatically discover all locales. Ready-to-use detailed store descriptions are in `store/<locale>/description.txt`. Documentation stays bilingual.
