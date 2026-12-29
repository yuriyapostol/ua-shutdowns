# Changelog

**English** · [Українська](CHANGELOG.uk.md)

## 1.2.0 — 2026-12-29

- When DTEK suspends schedules, address cards in the affected region show the emergency outage status in place of outage times for today and future dates. You can share the status as text or via QR code.
- The Chrome Web Store description sync script now matches regional language codes that differ between the package and the developer dashboard, such as `pt_PT` and `pt-PT` for Portuguese (Portugal).

## 1.1.3 — 2026-12-12

- Reduced the release package size by omitting translator descriptions and placeholder examples, and compacting locale JSON files. Source catalogs retain all translation context.
- Added Bulgarian, Hungarian, Portuguese (Portugal), Swedish, Norwegian Bokmål, Danish, Finnish, Lithuanian, Latvian, Estonian and Crimean Tatar (Latin script), bringing the interface to 22 languages with localized dates and calendars. Detailed store descriptions and localized screenshots are available in 21 languages.
- Automatic language selection uses the first supported language from the browser’s preferences, with regional variants taken into account. If none has a translation but Russian is listed, it uses Ukrainian. Manual choices keep their priority.
- Improved wording on the home screen and in both sharing templates so dates read naturally as part of each language’s phrases.

## 1.1.2 — 2026-12-11

- Added an animated loading indicator beside an address during manual and automatic schedule updates, and on the save button while address fields load or the address is being saved.
- Restored synchronization of field changes with the open DTEK page during ordinary address editing. Saving waits for field loading to finish; if the current page cannot provide the data, a fresh update of the saved address starts for the open region.
- After saving a corrected address, the outage group and schedule are read again from the DTEK page when its fields match the saved address. This clears the misleading unverified-group warning after successful verification on the website.
- Added automatic recovery of the connection to an existing DTEK page after an extension update or loss of response from the page script. Opening the form reloads that same tab while preserving entered fields; responsive pages are not reloaded.

## 1.1.1 — 2026-12-09

- Added fallback schedule retrieval in a temporary background tab when the open DTEK tab is unavailable to the extension. Manual address input remains protected.
- Applied a consistent font throughout the interface, including buttons and form fields. Reduced home screen spacing so two addresses in different regions fit without scrolling when the heading wraps to two lines.
- Removed persistent highlighting of the address shown on DTEK: card borders highlight only on hover.
- Address cards without a retrieved outage group now show “unknown group” instead of “group —”. Added the corresponding text in all eleven languages.
- Reorganized interface code and styles, added source syntax checks, release package checks and browser scenarios to CI, and updated developer documentation and localized store screenshots.

## 1.1.0 — 2026-12-08

- Added an address menu for editing, moving and deleting addresses. Regional address order is saved; unavailable movement items are hidden. Deletion with confirmation is available from the home screen menu instead of the editing form.
- A normal DTEK page reload fills the region’s first address again. Viewing another address does not change this default.
- Added a compact sharing template with the weekday, date without the year and outage times. Arrows below Copy switch between this and the full template. Edits are preserved when switching; copying and the QR code use the current text.
- Archive cards now show current linked addresses below the locality and outage group. Long names are truncated, with full text available on hover. Day and record counts appear on separate lines.
- Aligned button and menu styling: transparent buttons highlight on hover, and an open menu’s button stays highlighted. Removed color transitions and updated icons and deletion styling.
- The “Address saved.” message disappears after three seconds.
- Clarified translations and string descriptions in all eleven languages. Updated the READMEs, translation guidance and store descriptions.

## 1.0.0 — 2026-12-06

- When no DTEK tabs are open, automatic refresh creates a temporary background tab and closes it after receiving data. If the user switches to that tab, it stays open. When a tab cannot be opened or restored, an Open button lets the user complete the update; the notice appears at most once per regional operator.
- Reduced the default automatic refresh interval to 30 minutes. Previously saved intervals and disabled automatic refresh remain unchanged.
- Added viewing on the DTEK website by clicking an address, locality or regional operator heading. If the required values are already selected, the tab is simply activated without reloading. Otherwise, only the first different component and the necessary dependent fields are selected: locality viewing stops at the locality, and regional viewing opens its page without entering an address. The extension popup closes after successful opening; errors stay below the relevant address.
- Aligned the add and edit address forms: both offer to open DTEK when needed, empty fields are validated separately, and errors and warnings appear beside the relevant fields or above the buttons. Opening the website during editing preserves entered data and returns to editing rather than adding an address.
- Standardized notice styling and placement across the home screen, address forms, Settings, archives and schedule sharing: warnings have yellow backgrounds and errors have pale red backgrounds. Address notices appear below their cards, date errors below the date controls, and copy results below the text and above the QR code. Shortened the DTEK popup close button label and placed the automatic closing checkbox below the notice text.
- Settings saved, schedule copied, address deleted and archive deleted confirmations now disappear after three seconds. Failed settings saves have a retry button that saves the same attempted value.
- Added a Help screen with an information button before Settings: brief instructions, the current version, developer details and links to the repository, documentation and support.
- Licensed the project under MIT. Added LICENSE, license references in the READMEs, package metadata and Help, and inclusion in release archives; third-party components retain their own licenses.
- Reviewed all eleven interface languages against Ukrainian: updated automatic refresh notices, Help terminology and forms of address. Translated remaining English translator descriptions into each catalog’s language and corrected outdated context; locale validation now rejects English descriptions copied verbatim into non-English catalogs. Updated documentation and data handling descriptions.
- Store screenshot capture rejects black images, including those produced after the desktop locks, before replacing existing images.

## 0.8.6 — 2026-12-04

- Automatic refresh now loads a fresh document for each address, as manual refresh does, and binds the address before navigation, including for discarded tabs. A fresh shared group archive timestamp no longer replaces verification of the address actually selected on the page.
- Added notices for a locality, street or building missing from DTEK’s lists, below its address card and the corresponding add/edit form field. Notices survive reopening the popup, clear after successful selection and leave saved schedules unchanged.
- A successful response without the requested value is distinguished from a failed request or an unfinished list load: minute retries are skipped, and the next check uses the normal interval or a manual refresh. Delayed responses for another street cannot establish that a building is missing, and similar names are not substituted for missing entries.
- Schedule retrieval errors now allow at most three attempts per cycle: the initial attempt and two retries, one minute after each failure. After the third failure, the configured interval applies; the next cycle and successful manual updates reset the counter. Service worker restarts preserve the current limit.
- Removed restoration of the original address and region after automatic refresh. The last loaded address remains selected without changing tab focus.
- Updated the example address to “Київ, Хрещатик, 4”, translated notices and store materials in all eleven languages. Release packages include the list-status script; no new permissions or host access were added.

## 0.8.5 — 2026-12-02

- Fixed Chrome Web Store screenshot verification timeouts after Google's PNG color conversion. Verification preserves exact dimensions and alpha while bounding both maximum and mean RGB differences; wrong languages, reordered images and changed image content are rejected.
- Added automatic confirmation when removing old screenshots, including dialogs with nested heading text. Interrupted uploads retain the correct image prefix and replace only the rest of the gallery. Upload errors include the latest comparison result.
- Draft saving is verified by reading the description and images in a temporary tab in the same profile instead of waiting for a success notification. The temporary tab is closed, and the edited form is reloaded only after persisted data is confirmed. Review submission remains a separate action.
- Removed the repeated extension name from the beginning of detailed store descriptions in all eleven languages. Updated instructions and browser tests for PNG conversion, removal confirmations and upload recovery.

## 0.8.4 — 2026-12-02

- Added Czech, Romanian, Slovak and Dutch translations for the interface, calendar, date formats, shared schedules and store descriptions, bringing the total to eleven languages.
- Refined the English summary and labels for conflicting archived schedule variants, aligned French and Italian schedule and archive terminology, and standardized forms of address in Spanish messages. Translator descriptions in every catalog now use that catalog's language, preserving usage context and placeholder meanings. The Ukrainian catalog is now the primary translation reference.
- Improved language, refresh-interval and archive-retention fields in Settings while preserving accessible names for screen readers. Aligned hints and validation styling; disabled fields no longer receive active borders. Long schedule notices wrap within their column.
- Refreshed localized screenshots and prepared materials for all eleven languages. The screenshot generator discovers languages from the catalogs; the banner generator supports the four new translations.
- Added browser automation for Chrome Web Store descriptions and screenshots using the screenshot browser profile: automatic dashboard control detection, previews without edits, backups, persisted-draft verification and retries after failures. Missing package locales are checked before editing; review submission remains a separate action.

## 0.8.3 — 2026-12-01

- When a DTEK popup appears while the extension is open, an inline offer on the current screen lets users close it without interrupting address entry. On the address list, the notice appears below the date controls. Users can close the popup once or enable automatic closing; after declining, the automatic closing checkbox stays hidden for a month.
- The offer to open the DTEK website disappears after navigation and stays hidden while the requested tab loads, including when reopening the extension. Entered address fields are preserved.
- Standardized button styling: default buttons are gray without borders and turn yellow on hover; buttons in yellow notices are yellow and fit their text. Refined the automatic popup-closing offer screen and vertically centered the text in address cards.
- Fixed an uncaught `Extension context invalidated` error in the DTEK popup-closing script after reloading or updating the extension. The old script stops observing and retrying popup closure when its extension context becomes unavailable.
- Updated extension icons and store materials, with localized banners and screenshots for all seven languages and commands to prepare them.

## 0.8.2 — 2026-11-30

- The popup stays open after manual schedule refresh; received data and the update time appear in the address card automatically.
- Opening the extension popup no longer changes schedule update times or postpones the next automatic refresh. The popup shows saved data; schedules refresh at the configured interval or manually.
- Manual refresh from an address card uses an existing DTEK tab without changing focus, including from another website or browser window. The requested region is preferred; a new tab is created only when no DTEK tabs are open.
- For automatic refresh, DTEK tabs unloaded from memory (`discarded`) are reloaded in the background. Frozen tabs still wait for the user to return. Manual refresh immediately attempts to reload a sleeping tab without waiting for its scripts to respond; when no DTEK tabs exist, it creates a new background tab.
- Simplified the store descriptions in all seven languages with shorter explanations of features, refresh requirements and privacy. The “New in 0.8.2” section covers the latest fixes.

## 0.8.1 — 2026-11-29

- Added automatic refresh, enabled by default every 60 minutes from each address’s latest update. It prefers the address’s own tab, then the same region, then another DTEK region. Tabs are never activated; manual input is protected until switching away or for 30 seconds.
- Added a refresh button with the latest update time, independent of the selected day. Earlier days include a compact localized date and, when needed, the year; addresses without updates show “Not updated”. This button opens the schedule instead of the address text.
- Refined address cards: the group follows the locality, long names fit on one line with ellipses, and outage intervals are centered in their column. A gray border marks the current address; other cards respond to hover and focus.
- Keep the address list open after adding an address. Prefilling the form leaves the DTEK page unchanged, and a ready schedule is read without reselecting the address or reloading. Form notices no longer jump between fields and use a light yellow background.
- Updated settings text, all seven store translations and privacy materials for automatic refresh. Archive retention now uses the full settings width.
- Release notes now include all versions since the preceding published stable GitHub release. Releases also include a separate archive of store descriptions, screenshots and privacy guidance; store metadata still requires a dashboard update.

## 0.8.0 — 2026-11-28

- Automatically open and retrieve the schedule after saving a new address.
- Prefill the new address form from the active DTEK page. Editing a saved address does not import values from the page.
- As a new address is entered, select its locality, street and building on the open website for the selected region.
- Offer to open the regional website when needed. Reuse a tab showing another DTEK region, or open a new tab while preserving an unrelated website. Keep entered fields after navigation.
- Prevent conflicting address selection between installed versions of UA Shutdowns, such as a Web Store version and a local development version. All installed versions must be updated for this fix to work.

## 0.7.3 — 2026-11-26

- Fixed schedule display for new and re-added addresses in the same outage group: days with multiple versions are no longer skipped. Each date shows the version with the latest received timestamp, falling back to the last entry when timestamps are absent. Timestamp ties also use the last entry. Receiving an earlier version again makes it current for all linked addresses.
- Simplified address histories in storage schema **2**: each date links to an archive using only `archiveId`, without a `snapshotId`. History from previous groups and regions is preserved, while the current schedule version is selected from the archive. Schema 1 is not converted automatically; existing data requires a one-time conversion.
- Clarified address deletion confirmations in all seven languages: the message includes the outage group and explains that its schedule archive is retained without a link to the address. Addresses with no known group use wording without a group number.
- Removed the status line’s minimum height so empty messages no longer reserve extra space.

## 0.7.2 — 2026-11-26

- Added configurable archive retention in days, defaulting to **365 days**. Older schedule dates, all their saved versions and linked address history entries are removed when schedules are read or saved; changing the retention period applies immediately. Today's and future schedules are preserved.
- Replaced **Group archives** with **Schedule archives**: cards grouped by region show the locality, outage group, saved day count and total record count in parentheses. Each card has only a trash icon, and deletion requires confirmation.
- Added a compact **Schedule archives** link below the retention setting, without an arrow. Matched the archive deletion summary font to address deletion confirmations.
- Automatically corrected the saved locality name “київ” to “Київ” for Kyiv city archives while preserving schedules and address links.
- Updated the header logo and extension icons. Added translations for the archive controls in all seven interface languages and aligned the README, privacy policies and store descriptions with the new retention behavior.

## 0.7.1 — 2026-11-25

- Added German, French, Spanish, Italian and Polish interface languages. All 163 messages are translated, including address and archive management, accessibility labels and schedule sharing; translator descriptions are provided in each language.
- Added regional date and calendar defaults for Germany, France, Spain, Italy and Poland, including localized date format hints, month and weekday names, Monday-first weeks and full dates in shared schedules. Matching browser regional settings remain respected, including variants such as French Canadian and Swiss German.
- Preserved Ukrainian address input and examples in all languages, as required by DTEK websites. Updated the language lists in both README files and added checks for the new languages and their regional formats.

## 0.7.0 — 2026-11-25

- Separated schedule archives from address profiles, using stable locality and outage-group identifiers. Deleting an address removes its street, building and private history links; group archives remain without that information.
- Added **Settings → Group archives** to browse schedules by date, view conflicting versions separately and delete archives with confirmation. Deleting a shared archive also removes its schedules from every linked address’s history.
- Address editing now distinguishes corrections from a different location. Substantive edits show the previous and new addresses with **Correcting the address / This is a different place** choices. Corrections retain history; a different place starts a new history while previous group archives remain available.
- Changes to case, spaces, or adding/removing street or locality types save directly and preserve the confirmed group and schedules. Changes to an explicit type, name, region, building letter, digit or separator require clarification.
- Added protection against stale tab responses and outdated edits from another window. Shared schedules do not overwrite an individual address’s history, and ambiguous versions are not selected automatically.
- Refined archive and address-confirmation screens with compact navigation rows, right arrows, gray buttons with yellow highlights, and trash icons with red delete-button highlights. Archived schedules show outage intervals and supply-line labels instead of full sharing text.
- Fixed calendar day rendering in both interface languages. Updated Ukrainian and English documentation for addresses, editing, archives and data deletion.

## 0.6.3 — 2026-11-25

- Added an interface language selector in Settings: Ukrainian, English, or “Same as browser” by default. The choice is saved and applied immediately to interface text, date formats, the calendar and shared schedules, while preserving matching browser regional settings.
- Simplified Settings by removing repeated save hints and their separators.
- Fixed repeated schedule synchronization errors in DTEK tabs left open after reloading or updating the extension. Scripts now stop observing when their extension context becomes unavailable, while ordinary save failures remain visible and synchronization can recover.
- Updated the translation workflow and release archive to include generated language catalogs. Added checks for catalog consistency, language switching and persistence, save failures, and extension context invalidation.

## 0.6.2 — 2026-11-24

- Moved the settings button to the right side of the home screen header. It now has a subdued icon, a transparent default background and the same compact hover area as the calendar's month and year controls.
- Centered the home screen's empty-address and region-selection hints.
- Added a visible, accessible reminder to enter addresses in Ukrainian regardless of the interface language, matching the DTEK website. Refined the English settlement label to “City, town or village”.
- Standardized address examples in translations and documentation as “Київ, Хрещатик, 4”. Clarified that address values and examples remain Ukrainian, while date formats and calendar weeks follow the user's locale and regional settings.

## 0.6.1 — 2026-11-24

- Declared `yuriyapostol/qrcode-generator` as a GitHub dependency pinned to the `v3.4.0` tag, with its exact source commit and transitive dependencies recorded in `package-lock.json`.
- Added `npm run vendor:sync` and `npm run vendor:check` to update the required QR modules, license notice and source information, and detect differences from the locked dependency.
- Added dependency installation, vendor verification and automated tests to CI for main-branch changes, pull requests and releases. Added tests for synchronization and UTF-8 SVG QR generation.
- Simplified the QR library update instructions in both README versions. The library remains at version 3.4.0; installing and running the extension still requires no npm or build step.

## 0.6.0 — 2026-11-23

- Clarified DTEK coverage in the extension name, description, window headers and regional operator field.
- Added a complete English interface with automatic language selection based on Chrome's interface language. Other languages fall back to English.
- Localized date entry, calendar month and weekday names, the first day of the week, and shared schedule text. US English uses `MM/DD/YYYY`; British English uses `DD/MM/YYYY`. Ukrainian retains `DD.MM.YYYY`.
- Prepared the interface for additional languages without JavaScript changes: descriptive message keys, translator context, named placeholders and locale settings in each catalog. Added automatic validation of all language catalogs.
- Reorganized the README for users, made English the main documentation language and added Ukrainian versions with language links. Documented installation, DTEK coverage, local data storage and privacy.
- Added English and Ukrainian Chrome Web Store descriptions, including the extension's independent, unofficial status, and bilingual instructions for adding interface and store translations.
- GitHub release notes are now generated from both changelogs, with Ukrainian first and English second. Publishing stops if either language's release entry is missing or empty. Release archives include all interface catalogs and both documentation languages.

## 0.5.2 — 2026-11-22

- The date field automatically selects the day, month or year when moving to a different component. Moving the cursor within a component and manual selections remain unchanged. Focusing without clicking or opening via the calendar icon selects the day.
- Fixed Tab and Shift+Tab navigation between the date control and the open calendar, skipping unavailable controls. Replaced the dropdown arrow with a compact calendar icon.
- Increased text contrast for field values, city names and outage groups in address cards. Increased time intervals to 15 px and removed the colon after the group label. Centered action result messages.
- Disabled field autofill and added a pointer cursor over dropdown arrows.
- Added a project GitHub link at the bottom of the home screen.

## 0.5.1 — 2026-11-22

- Replaced the system date picker with a custom Ukrainian calendar with quick month and year selection and keyboard navigation. The current day has an outline; the selected day has a yellow background.
- Dates can be edited directly in `DD.MM.YYYY` format. Enter or leaving the field confirms input; Escape cancels changes. Invalid dates are marked as errors.
- The calendar opens over schedules when the date field is activated and adapts to available space. Added dropdown shadows and scrolling for long lists, and increased the regional operator list height.
- Unified field fonts, hover and focus styles. Replaced checkmarks in select lists with yellow highlighting and prevented month names from wrapping.
- Added rounded corners around the QR code. Updated extension icons and enlarged the header logo.

## 0.5.0 — 2026-11-21

- Added a Share schedule screen with the selected day's schedule text, a copy button and a QR code for phones. Replaced the copy button in address cards with a share button.
- Schedule text can be edited before sharing without changing the saved schedule. Copying uses the edited text; the QR code updates after a 500 ms typing pause.
- QR codes are generated locally using `yuriyapostol/qrcode-generator`, with Ukrainian text support. Package modules are included in the extension archive.
- Fixed schedule synchronization: opening the extension rereads the active DTEK tab's table and displays cards after the latest data has been saved.
- Schedule observation continues when the website replaces the table, loads it late, or the initial save fails.
- Aligned text input and select styling: shared fonts, hover and focus effects, more compact labels, a dropdown matching the select width, and an arrow that rotates when opened. Clicking labels no longer activates fields.

## 0.4.1 — 2026-11-19

- Updated button and checkbox styling and moved the back button into the screen heading.
- Moved address deletion confirmation to a separate screen, with a return to editing that preserves unsaved changes.
- When editing, the save button is enabled only after changes. For an unchanged address it is yellow and disabled. When adding an address it is enabled immediately.

## 0.4.0 — 2026-11-16

- Added recognition of today's and tomorrow's DTEK schedules: full-hour and half-hour outages are merged into continuous intervals. Schedules for two supply lines are displayed separately.
- Address cards display the outage group and intervals for the selected day. Groups and schedules update after address selection and when the visible tab's table changes.
- Added date selection with arrows, a calendar and compact today, tomorrow and other date shortcuts that share the same selection state.
- Added copying of a text schedule with its date, weekday, region, city, outage group and intervals.
- Schedules are stored by date with each day's outage group. Current and future days update, while past days remain in the archive. Missing website data does not erase the last received schedule.
- Separated the archive from the address list: deleting an address normally retains its history, and adding it again restores it. An unchecked-by-default Delete the archive for this address option allows full removal. Previously saved schedules are migrated automatically.
- Added the `unlimitedStorage` permission for long-term local archives without automatic data expiration.
- After detecting a popup in the active DTEK tab, the extension automatically offers to enable popup closing. Declining postpones the offer for 31 days. Detection resumes immediately when returning to the tab.
- Moved address selection from a service URL fragment into internal tab state. Old fragments are removed while preserving the selection. Different tabs remain independent.
- Updated address list styling, icons, highlighting and button layout. Added a background service worker and a minimum Chrome version of 127 for opening the extension window automatically.

Verified with 126 automated tests and browser scenarios covering addresses, dates, copying, and retaining or deleting archives.

## 0.3.1 — 2026-10-29

- Replaced the Edit label in the address list with an icon with an accessible name and tooltip.
- Shortened the README Features section.
- Fixed opening second and subsequent addresses in the current tab: reloading occurs only after confirming the selected address URL.
- If navigation is unconfirmed or fails, the previous address is not reloaded.

## 0.3.0 — 2026-10-29

- Added the Power outage schedule home screen with addresses grouped by DTEK regional operator.
- Added separate screens for adding and editing addresses and for settings. Address deletion requires confirmation.
- Clicking an address opens its schedule in the current tab of any supported DTEK website. From other pages, it opens a new tab.
- Each tab receives a selected address ID so different addresses do not overwrite one another's selection.
- Previously saved addresses are migrated to the list. Their region must be selected before first opening.
- Added the temporary `activeTab` permission to identify the current website after clicking the extension icon.

Verified with 57 automated tests and browser scenarios covering adding, editing, opening, deleting and migrating addresses.

## 0.2.0 — 2026-10-29

- Added support for all five DTEK regional websites: Kyiv, Kyiv region, Dnipropetrovsk region, Odesa region and Donetsk region.
- Accounted for Kyiv's form without a city field. Addresses from other cities are not entered into it.
- Preserved automatic address selection and popup closing on all supported pages.
- Updated the extension description and documentation. Added a changelog and downloads via GitHub Releases.

Verified on live regional websites. All 45 automated tests passed.

## 0.1.1 — 2026-10-28

- Renamed the extension to UA Shutdowns.
- Added a settings window with addresses saved locally in the browser.
- Removed the default address: automatic selection does not run until an address has been saved.
- Changed searching to use whole words with progressive refinement and added comparison of similar spellings.
- Automatic selection stops after user interaction, failed searches or a timeout.
- Added an automatic popup closing checkbox, immediate saving and repeated closing attempts.
- Aligned the window styling with DTEK's design. Fonts work offline.

## 0.1.0 — 2024-07-17

- Initial extension for DTEK Kyiv Regional Grids.
- Automatically selected a city, street and building from an address specified in code.
- Added Ukrainian and English localization.
