# Chrome Web Store — Privacy practices

**English** · [Українська](privacy-practices.uk.md)

Updated for version 1.0.0 on 6 December 2026. These are submission notes, not a substitute for the dashboard fields or the [privacy policy](../PRIVACY.md). Copy the relevant answers into Chrome Web Store Developer Dashboard → Privacy practices. Verify against the actual form before submission.

## Single purpose description

Retrieve, view, archive and share DTEK power outage schedules for user-selected addresses in supported Ukrainian regions.

## Permission justifications

| Field | Text to copy |
| --- | --- |
| storage | Store user-entered addresses, outage groups, schedule history, missing-entry notices and preferences locally. Session storage associates a DTEK tab with its selected address. Data is not synced to a developer backend. |
| unlimitedStorage | Keep a user-controlled local archive of daily outage schedules and their versions with configurable retention (365 days by default). This prevents Chrome's normal local storage quota from interrupting archive retention. Users can delete archives in Settings. |
| alarms | Run schedule refresh at the configured interval (30 minutes by default; users can disable it), including when the extension popup is closed. |
| activeTab | When the user opens the extension, inspect the active tab URL to recognize a supported DTEK schedule page, refresh its displayed schedule and reuse the current DTEK tab when opening a saved address. No general browsing-history archive is created. |
| Host access / content scripts, if shown | Content scripts run only on HTTPS /ua/shutdowns pages of dtek-kem.com.ua, dtek-krem.com.ua, dtek-dnem.com.ua, dtek-oem.com.ua and dtek-dem.com.ua, including subdomains. They fill addresses, read outage groups, displayed schedules and public address-list loading status, and optionally dismiss obstructing popups. The bundled MAIN-world helper observes list readiness without additional network requests. Host access also identifies supported tabs for automatic refresh. If none are available, the extension opens a temporary background tab and closes it after updating; a tab the user activates stays open. Explicit viewing actions activate the requested DTEK tab. |

## Remote code

Select **No, I am not using remote code**. All executable extension code and the QR generator are bundled in the installation ZIP. Reading data from a DTEK page is not downloading executable extension code.

## Data usage

Do not confuse “the developer receives no data” with “the extension handles no data”. Addresses are stored locally and entered into third-party DTEK forms. Schedule content is read from those sites. The FAQ requires disclosure of local processing too.

Recommended categories to review against the dashboard's exact definitions:

| Category | Reason |
| --- | --- |
| Personally identifiable information | User-entered street/building addresses; no names, email addresses or account credentials are requested. |
| Location | The selected postal location (region, locality, street, building); no GPS, IP geolocation or live device location is requested. |
| Website content | Outage groups, dates and schedule intervals read from DTEK schedule pages. |

Do not declare health information, financial/payment information, authentication information or personal communications: the extension does not collect them. It does not record clicks, mouse movement or keystrokes for analytics. It checks the active tab URL and identifies open supported DTEK tabs for its features, but does not build or transmit a browsing-history archive; if the form's definition includes this necessary URL processing, disclose it under Web history as applicable. Review the live wording rather than treating this document as a completed declaration.

The three Limited Use certifications are consistent with the current implementation: no sale or transfer outside permitted use, no unrelated use or transfer, and no use for creditworthiness or lending. Check them only after reviewing the statements in the dashboard.

## Privacy policy URL

https://github.com/yuriyapostol/ua-shutdowns/blob/main/PRIVACY.md

Use the published policy URL and review the dashboard declarations for 1.0.0. Permissions and host access are unchanged from 0.8.6; temporary background tabs, unfinished address forms and local update notices are documented in the policy. The policy links to the Ukrainian version.

## References

- https://developer.chrome.com/docs/webstore/cws-dashboard-privacy
- https://developer.chrome.com/docs/webstore/program-policies/user-data-faq
