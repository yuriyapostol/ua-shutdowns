# UA Shutdowns — DTEK power outage schedules

**English** · [Українською](README.uk.md)

Power outage schedules for your addresses. A Google Chrome extension that makes it easier to get, view and share schedules from DTEK websites.

## Features

- Save multiple addresses and view the outage group and outage times for each one.
- Open the relevant DTEK website and fill in your address automatically.
- Automatically refresh schedules through existing DTEK tabs, every 60 minutes by default.
- Keep a history of received schedules and view them by date, including offline.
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
4. Save the address. The extension reads the outage group and schedule from the ready page without reloading it. If the address is not yet selected on the page, the extension opens its schedule automatically. After saving, the address list stays open; a gray border marks the address shown in the active tab.

Entered fields are kept as a draft while navigating to the website. Editing a saved address does not import values from the open page.

You can add multiple addresses.

Enter addresses in Ukrainian, as they appear on the DTEK website, regardless of the interface language. Otherwise, the address will not be found. For example: city — `Київ`, street — `Хрещатик`, building — `4`.

### Edit an address

Click the pencil next to an address, make your changes and click **Save**.

Changes to case, spaces, or adding/removing a street or locality type save directly, keeping the group and schedules. For example, `17 А` → `17 а`.

For other changes, the extension shows **Before / After** and asks you to choose:

- **Correcting the address** — keep its history.
- **This is a different place** — start a new history while keeping previous group archives.

Changing a type (street → lane, city → village), a building letter or a digit may mean a different place. After such changes, open the address on the DTEK website to verify its group again.

### View schedules by date

On the home screen, choose today, tomorrow or another date using the arrows or calendar. Schedules for buildings with two supply lines are displayed separately.

In Settings, choose Ukrainian, English, German, French, Spanish, Italian, Polish, Czech, Romanian, Slovak, Dutch, or **Same as browser** (the default). The automatic option follows Chrome's interface language and uses English for unsupported languages. Changes are saved and applied immediately, including shared schedule text. Date formats and calendar weeks follow the user’s locale, including its regional settings: date component order and separators, month and weekday names, and the first day of the week. For example, US English uses `MM/DD/YYYY` and weeks starting on Sunday; British English uses `DD/MM/YYYY` and weeks starting on Monday. When Chrome’s language matches the chosen translation, its regional settings are preserved; otherwise the translation’s default locale is used. Outage dates always refer to the time in Kyiv.

The extension receives data from open DTEK schedule pages. To update an address’s schedule, click the refresh icon or timestamp at the bottom of its card and wait for the website to load the data. This shows the latest loading time from the saved outage-group records, independent of the selected day, with a date for earlier days and a year when different from the current year. If no update time is known, the button shows “Not updated”. Only previously saved schedules are available offline.

**Schedule not received** or **Schedule not saved** means there is no data for the selected date. It does not mean there will be no outages.

### Automatic refresh

Automatic refresh is enabled after installation with a **60-minute** interval. Change the interval (1–1440 minutes) or disable it in **Settings**. Each address’s interval starts at its latest update, including a manual update.

After a schedule retrieval failure, the extension retries after one minute, up to three attempts per address in a cycle. After the third failure, the next cycle starts after the configured interval with a fresh counter. A successful update, including a manual update, resets the counter and resumes the normal interval. Failed attempts do not change the last successful update time. Building selection accounts for spacing and lookalike Latin and Ukrainian letters, but never substitutes a different number, letter, or suffix.

If DTEK successfully loads a list without the requested locality, street, or building, a notice appears below the address card and its corresponding form field. This is not a request failure: minute retries are skipped, and the address is checked again at the normal interval or manually. Saved schedules remain available.

An open tab showing the exact address is used first, then another address’s page in the same DTEK region. Only when neither exists is a tab for another DTEK region reused. No new tabs are opened, unrelated websites and tab focus are left alone, and the last loaded address and region remain selected afterwards. Each address loads a fresh document, as with manual refresh.

Tabs unloaded from memory (`discarded`) are reloaded in the background without changing focus. Frozen tabs wait for the user to return. If the site cannot work in the background, the same retry limit applies. Manual address input stops the current refresh; another refresh is allowed after 30 seconds without input or after switching away from that tab. Chrome must be running; computer sleep or suspended tabs may delay updates.

### Archives and deletion

Schedules are kept for **365 days** by default. Change the retention period in days in **Settings**. Older schedule dates and their links in address histories are removed when stored schedules are read or saved; changing the period applies immediately. Under **Settings → Schedule archives**, cards grouped by region show the locality, outage group, saved day count and total record count (including different versions). Use the trash icon to delete an archive, with confirmation.

To delete an address, open it for editing and click the trash icon. Its street and building are removed; group archives remain. For a new or re-added address, saved schedules appear after its group is confirmed on the website. Each date shows the version with the latest received timestamp; if all versions lack timestamps, the last entry in the list is used. Timestamp ties also use the last entry. Previous versions remain in the archive.

Storage schema 2 keeps only address/date links to an `archiveId` in `histories`, without a reference to a specific schedule version. This preserves the history of previous address groups and regions; the latest version is selected from the linked archive. Schema 1 is not converted automatically.

Delete an archive separately in Settings, with confirmation. This also removes its schedules from every linked address's history.

### Share a schedule

Click **Share schedule** next to an address. On the sharing screen, copy the text or scan the QR code with your phone camera.

You can edit the text before copying it. The QR code will also contain the edited text; the saved schedule remains unchanged.

### Close popups

In **Settings**, enable automatic closing of popups on DTEK websites. If a popup appears while the extension is open, a yellow notice on the current screen lets you **Close window** once or select the checkbox for automatic closing. After choosing **Do not enable**, the checkbox stays hidden for a month; the setting remains available at any time.

## Privacy and stored data

[Full privacy policy](PRIVACY.md) · [Chrome Web Store privacy submission notes](store/privacy-practices.md)

Addresses, settings and schedule history are stored only locally in your browser. The extension does not send this data to the developer and does not use analytics or tracking.

To retrieve a schedule, the selected address is entered into the form on the relevant DTEK website and processed by that website. Schedules are shared only when you choose to do so; QR codes are generated locally without sending their content to external services.

Group archives contain no streets or buildings. Uninstalling the extension clears all its stored data; separate backup files on disk remain.

## Updates and help

If you installed the extension from an archive, download the new release ZIP and replace the files in the installation folder. Click the extension's reload button at `chrome://extensions` and reload any open DTEK pages.

If an address appears under **Select a regional operator**, edit it, select a region and save it.

[Chrome Web Store](https://chromewebstore.google.com/) · [GitHub releases](https://github.com/yuriyapostol/ua-shutdowns/releases) · [Changelog](CHANGELOG.md) · [Report a problem](https://github.com/yuriyapostol/ua-shutdowns/issues)

## For developers

To install from source, select the repository folder in the **Load unpacked** step.

QR codes use [qrcode-generator v3.4.0](https://github.com/yuriyapostol/qrcode-generator/tree/v3.4.0), declared in `package.json`. Required modules are committed in `vendor/`, so installing the extension needs no npm or build step.

Development checks:

```sh
npm ci --ignore-scripts
npm run vendor:check
npm test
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
