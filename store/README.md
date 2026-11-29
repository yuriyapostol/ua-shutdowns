# Chrome Web Store materials

**English** · [Українська](README.uk.md)

Detailed listing descriptions cover every interface language shipped in version 0.8.1. They are plain text for pasting into the Developer Dashboard; repository changes do not update the store automatically.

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

The descriptions cover guided address setup, update timestamps, automatic refresh (enabled every 60 minutes by default), supported regions, offline limitations, Ukrainian address input, local storage, DTEK processing and user-initiated sharing. Every language includes changes in 0.8.0 and 0.8.1 since 0.7.3.

The materials reflect version **0.8.1**. GitHub Release includes two separate archives:

- `ua-shutdowns-0.8.1.zip`: upload this extension package on the dashboard’s Package tab.
- `ua-shutdowns-store-0.8.1.zip`: unpack this handoff archive; it contains all seven descriptions, screenshots, privacy guidance and the complete bilingual release notes. It is not an extension package.

Update Store listing descriptions (including their translated changes since 0.7.3), screenshots and Privacy practices in the developer dashboard. In particular, review the added `alarms` permission and supported-site access for automatic refresh. Uploading the extension ZIP does not update those fields, and this repository has no automated Chrome Web Store publication workflow. See [Google’s update instructions](https://developer.chrome.com/docs/webstore/update).

GitHub notes automatically use the preceding published stable GitHub release, rather than the preceding commit or changelog heading. With 0.7.3 as the previous release, 0.8.1 includes both 0.8.1 and 0.8.0. A Web Store release can lag behind GitHub; confirm its published version in the dashboard before updating the listing. Preview any needed range with `python3 scripts/release_notes.py 0.8.1 --previous-version 0.7.3`.

Validation: `node scripts/check-locales.cjs` checks catalog completeness, name/summary limits and that each existing store locale has a nonempty description and a matching interface catalog. When adding a language, review description parity and the store's detailed-description limit as well.
