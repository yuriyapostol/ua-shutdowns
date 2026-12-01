# Chrome Web Store materials

**English** · [Українська](README.uk.md)

Detailed listing descriptions cover every interface language shipped in version 0.8.3. They are plain text for pasting into the Developer Dashboard; repository changes do not update the store automatically.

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

Generate five screenshots per language with `npm run store:screenshots -- --overwrite` after preparing a dedicated browser profile. See the [automation guide (Ukrainian)](SCREENSHOTS.uk.md). Captures are 1280 × 800 PNGs including the browser toolbar, real extension popup, and page scrollbar; Linux X11 and GNOME Wayland are supported.

Each locale also has `banner-440x280.svg` and `banner-440x280.png`. Run `npm run store:banners` to generate all seven from the [Ukrainian SVG](uk/banner-440x280.svg), changing only the translated caption and its line breaks and exporting 440 × 280 PNGs through Inkscape. Requires Inkscape and Ubuntu Light / Medium fonts. Existing outputs are replaced; the Ukrainian source SVG is preserved. Use `--languages en,pl` for selected languages or `--output /tmp/ua-shutdowns-banners` for another output directory. The script checks translated text bounds and PNG dimensions.

| Store field | Source |
| --- | --- |
| Name | `extension_name.message` in `_locales/<locale>/messages.json` |
| Short description | `extension_description.message` in the same catalog |
| Detailed description | `<locale>/description.txt` in this directory |
| Store icon | `images/icon-128.png` |
| Privacy policy URL | https://github.com/yuriyapostol/ua-shutdowns/blob/main/PRIVACY.md |
| Privacy practices | [English submission text](privacy-practices.md) · [Ukrainian guidance](privacy-practices.uk.md) |
| Screenshots | [Schedule](uk/screenshots/01-schedule.png) · [Sharing](uk/screenshots/02-share.png) · [Date selection](uk/screenshots/03-date.png) · [Settings](uk/screenshots/04-settings.png) · [Archives](uk/screenshots/05-archive.png) — Ukrainian, 1280 × 800 |
| Promotional banner | [Ukrainian SVG](uk/banner-440x280.svg) · [440 × 280 PNG](uk/banner-440x280.png); translated SVGs and PNGs in each locale directory |

Images for the Ukrainian store listing are kept in `store/uk/`. Add images for other languages under `store/<locale>/`. Materials in `store/` are uploaded to the store dashboard separately and are not included in the extension ZIP.

Upload the extension ZIP, select each supported listing language and paste its description. The manifest references the catalog name and short description. Preserve those catalog values when filling any corresponding fields. Detailed descriptions and screenshots are localized in the dashboard; Privacy practices is a declaration for the extension as a whole, rather than seven separate translations.

Descriptions link to existing English or Ukrainian documentation and clearly label its language. The public policy is maintained in those two languages. Do not imply that help or policies have additional translations.

The descriptions briefly explain the main features, supported regions, refresh requirements and privacy. The “New in 0.8.3” section covers significant changes for this version from the changelog. When preparing the next version, update that section in all seven languages; keep details in the changelog and documentation.

The materials reflect version **0.8.3**. GitHub Release includes two separate archives:

- `ua-shutdowns-0.8.3.zip`: upload this extension package on the dashboard’s Package tab.
- `ua-shutdowns-store-0.8.3.zip`: unpack this handoff archive; it contains all seven descriptions, screenshots, privacy guidance and the complete bilingual release notes. It is not an extension package.

Update Store listing descriptions (including the “New in 0.8.3” section), screenshots and Privacy practices in the developer dashboard. In particular, review the added `alarms` permission and supported-site access for automatic refresh. Uploading the extension ZIP does not update those fields, and this repository has no automated Chrome Web Store publication workflow. See [Google’s update instructions](https://developer.chrome.com/docs/webstore/update).

GitHub notes automatically use the preceding published stable GitHub release, rather than the preceding commit or changelog heading. With 0.8.2 as the previous release, 0.8.3 includes only its own changes; an older previous release also includes the intermediate versions. A Web Store release can lag behind GitHub; confirm its published version in the dashboard before updating the listing. Preview any needed range with `python3 scripts/release_notes.py 0.8.3 --previous-version 0.8.2`.

Validation: `node scripts/check-locales.cjs` checks catalog completeness, name/summary limits and that each existing store locale has a nonempty description and a matching interface catalog. When adding a language, review description parity and the store's detailed-description limit as well.

## Publishing update 0.8.3

1. Upload `ua-shutdowns-0.8.3.zip` from GitHub Release to the Package section.
2. In Store listing, replace the detailed descriptions for all seven languages with `<locale>/description.txt`. The news section should show 0.8.3.
3. Review the listing preview. The existing screenshots and banner can be used for this update.
4. Check Privacy practices against the files in this directory and verify the policy link. There are no new permissions or changes to data handling compared with 0.8.2.
5. Save the changes and submit the update for store review when ready to publish.

Main changes: close DTEK popups from the current screen; hide the automatic-closing checkbox for a month after declining; suppress repeated offers to open a website while it loads; standardize buttons; fix a popup-closing error after extension updates.
