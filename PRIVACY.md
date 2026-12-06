# Privacy policy — UA Shutdowns

**English** · [Українська](PRIVACY.uk.md)

Last updated: 6 December 2026. Applies to the current UA Shutdowns data handling.

UA Shutdowns is an independent Chrome extension maintained by Yuriy Apostol. It is not an official DTEK product.

## Purpose and information handled

The extension helps you retrieve, view, archive and share power outage schedules from supported regional DTEK websites. It handles:

- Addresses you enter: regional operator, locality, street and building number.
- Outage groups, dates, outage intervals, supply lines, observation times and saved schedule versions read from supported schedule pages.
- Interface language, popup-closing and automatic refresh preferences and related preference timestamps.
- Address lookup results: whether the requested locality, street or building was missing from a successfully loaded DTEK list, and the check time.
- Locally generated identifiers and address-to-schedule links. Temporary tab identifiers and address selections associate an open DTEK tab with the selected address.

It recognizes supported DTEK pages by their tab URLs. Automatic refresh is initially enabled every 30 minutes and can be changed or disabled in Settings. It retrieves saved addresses’ schedules through DTEK schedule pages. If none are open, it opens a temporary background tab and closes it after refreshing; a tab you visit stays open. If opening or waking a tab fails, a notice lets you open the page to finish updating. It does not build a browsing-history archive or track visits to unrelated websites. When enabled, popup closing examines and dismisses obstructing popups on supported schedule pages.

## Local storage and access

Addresses, preferences, schedule history and missing-entry notices are stored in Chrome's local extension storage on your device. Temporary tab selections, automatic refresh jobs, temporary tab ownership, tab-opening notices and retry counters, and unfinished address forms use session storage. If you open DTEK while editing an address, the staged fields and address revision are kept there so editing can resume without changing the saved address. Temporary technical identifiers for page coordination are also kept in the DTEK page’s session storage. The extension does not use Chrome storage sync, a developer-operated backend, analytics, advertising trackers or telemetry. It does not send your saved addresses or schedules to the developer.

Local storage is managed by Chrome; UA Shutdowns does not add its own encryption layer. Access to your device or browser profile may expose locally stored information.

## DTEK websites and sharing

To retrieve a schedule, the extension enters the selected address into the corresponding DTEK website form. That website processes the address and makes its own network requests over HTTPS. DTEK websites operate independently and apply their own privacy policies; their ordinary web requests may include your IP address, cookies and browser information. The extension does not send addresses to an additional developer service.

On supported pages, a bundled script observes DTEK’s address-list loading. It passes only public suggestion lists and loading states to the extension; these checks make no extra network requests.

Copying a schedule places the displayed text on your clipboard. QR codes are generated locally without an external QR service. The text may include the locality, outage group and any text you add. Someone who scans the QR code or receives copied text can read its contents. Copying, editing and sharing are initiated by you; the extension does not automatically publish schedules.

## Retention and deletion

Schedule archives default to 365 days of retention, configurable in Settings. Older schedule dates and linked address history entries are removed when schedules are read or saved; a retention change applies immediately. You can edit or delete addresses in the extension. Deleting an address removes its street, building and private history links from the current address records; locality and group archives remain without streets or buildings. You can delete group archives in Settings → Schedule archives. Removing a shared archive also removes its linked schedules from address histories. Locality metadata may remain after deleting an archive.

Uninstalling the extension removes its Chrome-managed extension storage. Files, clipboard contents, screenshots, backups or text you saved or shared separately are outside this deletion; remove these separately where needed. Uninstalling does not delete records independently held by DTEK or recipients.

## Limited use and changes

User data is used only to provide the extension's described features, in compliance with the Chrome Web Store User Data Policy, including its Limited Use requirements. The developer does not sell user data, use it for advertising or credit decisions, or provide human access to locally stored data through the extension.

Changes to data handling will be reflected in this policy with an updated date.

## Contact

Maintainer: Yuriy Apostol. For privacy questions, open a [GitHub issue](https://github.com/yuriyapostol/ua-shutdowns/issues). Issues are public: do not include your home address, private schedules or other sensitive information.
