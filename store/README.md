# Chrome Web Store materials

**English** · [Українська](README.uk.md)

Detailed listing descriptions cover every interface language shipped in version 0.8.2. They are plain text for pasting into the Developer Dashboard; repository changes do not update the store automatically.

| Locale | Language | Detailed description |
| --- | --- | --- |
| de | Deutsch | [de/description.txt](de/description.txt) |
| en | English | [en/description.txt](en/description.txt) |
| es | Español | [es/description.txt](es/description.txt) |
| fr | Français | [fr/description.txt](fr/description.txt) |
| it | Italiano | [it/description.txt](it/description.txt) |
| pl | Polski | [pl/description.txt](pl/description.txt) |
| uk | Українська | [uk/description.txt](uk/description.txt) |

## Fields and assets

| Store field | Source |
| --- | --- |
| Name | `extension_name.message` in `_locales/<locale>/messages.json` |
| Short description | `extension_description.message` in the same catalog |
| Detailed description | `<locale>/description.txt` in this directory |
| Store icon | `images/icon-128.png` |
| Privacy policy URL | https://github.com/yuriyapostol/ua-shutdowns/blob/main/PRIVACY.md |
| Privacy practices | [English submission text](privacy-practices.md) · [Ukrainian guidance](privacy-practices.uk.md) |
| Screenshots | [Schedule](uk/screenshot-01-schedule.png) · [Sharing](uk/screenshot-02-share.png) · [Date selection](uk/screenshot-03-date.png) · [Settings](uk/screenshot-04-settings.png) · [Archives](uk/screenshot-05-archive.png) — Ukrainian, 1280 × 800 |
| Promotional banner | [Ukrainian banner, 440 × 280](uk/ua-shutdowns-banner-440x280.png) |

Images for the Ukrainian store listing are kept in `store/uk/`. Add images for other languages under `store/<locale>/`. Materials in `store/` are uploaded to the store dashboard separately and are not included in the extension ZIP.

Upload the extension ZIP, select each supported listing language and paste its description. The manifest references the catalog name and short description. Preserve those catalog values when filling any corresponding fields. Detailed descriptions and screenshots are localized in the dashboard; Privacy practices is a declaration for the extension as a whole, rather than seven separate translations.

Descriptions link to existing English or Ukrainian documentation and clearly label its language. The public policy is maintained in those two languages. Do not imply that help or policies have additional translations.

The descriptions briefly explain the main features, supported regions, refresh requirements and privacy. The “New in 0.8.2” section covers significant changes for this version from the changelog. When preparing the next version, update that section in all seven languages; keep details in the changelog and documentation.

The materials reflect version **0.8.2**. GitHub Release includes two separate archives:

- `ua-shutdowns-0.8.2.zip`: upload this extension package on the dashboard’s Package tab.
- `ua-shutdowns-store-0.8.2.zip`: unpack this handoff archive; it contains all seven descriptions, screenshots, privacy guidance and the complete bilingual release notes. It is not an extension package.

Update Store listing descriptions (including the “New in 0.8.2” section), screenshots and Privacy practices in the developer dashboard. In particular, review the added `alarms` permission and supported-site access for automatic refresh. Uploading the extension ZIP does not update those fields, and this repository has no automated Chrome Web Store publication workflow. See [Google’s update instructions](https://developer.chrome.com/docs/webstore/update).

GitHub notes automatically use the preceding published stable GitHub release, rather than the preceding commit or changelog heading. With 0.7.3 as the previous release, 0.8.2 includes 0.8.2, 0.8.1 and 0.8.0. A Web Store release can lag behind GitHub; confirm its published version in the dashboard before updating the listing. Preview any needed range with `python3 scripts/release_notes.py 0.8.2 --previous-version 0.7.3`.

Validation: `node scripts/check-locales.cjs` checks catalog completeness, name/summary limits and that each existing store locale has a nonempty description and a matching interface catalog. When adding a language, review description parity and the store's detailed-description limit as well.

## Publishing update 0.8.2

1. Upload `ua-shutdowns-0.8.2.zip` from GitHub Release to the Package section.
2. In Store listing, replace the detailed descriptions for all seven languages with `<locale>/description.txt`. The news section should show 0.8.2.
3. Review the listing preview. The existing screenshots and banner can be used for this update.
4. Check Privacy practices against the files in this directory and verify the policy link. There are no new permissions or changes to data handling compared with 0.8.1.
5. Save the changes and submit the update for store review when ready to publish.

Main changes: the popup stays open during refresh; DTEK tabs are reused without changing focus; discarded tabs reload in the background; opening the popup does not change schedule retrieval times. Direct AJAX retrieval and hidden windows were not added in this version.
