# Chrome Web Store materials

**English** · [Українська](README.uk.md)

The extension interface supports 22 languages, including Crimean Tatar. Detailed listing descriptions are prepared in the 21 languages listed below; the number of descriptions does not limit the interface languages declared in the package. The cumulative “New in 1.1.*” section includes the significant changes in 1.1.3, without a separate interface-language inventory. They are plain text for pasting into the Developer Dashboard; repository changes do not update the store automatically.

Do not repeat the extension name as the first line of the detailed description: the store displays it separately from `extension_name`. Start with the explanation of what the extension helps users do.

Browser sync uses the running screenshot Chrome profile and automatically detects the extension and dashboard controls. `npm run store:sync -- --preview --text-only` compares content without edits; `--apply --text-only` saves and verifies drafts without submitting for review. No manual selector setup is required. See the [quick guide](SYNC.md).

Promotional banners are shared across locales in Chrome Web Store. The translated banners below are alternatives; choose one shared banner. Descriptions and screenshots can be localized.

| Locale | Language | Detailed description |
| --- | --- | --- |
| bg | Български | [bg/description.txt](bg/description.txt) |
| cs | Čeština | [cs/description.txt](cs/description.txt) |
| da | Dansk | [da/description.txt](da/description.txt) |
| de | Deutsch | [de/description.txt](de/description.txt) |
| en | English | [en/description.txt](en/description.txt) |
| es | Español | [es/description.txt](es/description.txt) |
| et | Eesti | [et/description.txt](et/description.txt) |
| fi | Suomi | [fi/description.txt](fi/description.txt) |
| fr | Français | [fr/description.txt](fr/description.txt) |
| hu | Magyar | [hu/description.txt](hu/description.txt) |
| it | Italiano | [it/description.txt](it/description.txt) |
| lt | Lietuvių | [lt/description.txt](lt/description.txt) |
| lv | Latviešu | [lv/description.txt](lv/description.txt) |
| nl | Nederlands | [nl/description.txt](nl/description.txt) |
| no | Norsk bokmål | [no/description.txt](no/description.txt) |
| pl | Polski | [pl/description.txt](pl/description.txt) |
| pt_PT | Português (Portugal) | [pt_PT/description.txt](pt_PT/description.txt) |
| ro | Română | [ro/description.txt](ro/description.txt) |
| sk | Slovenčina | [sk/description.txt](sk/description.txt) |
| sv | Svenska | [sv/description.txt](sv/description.txt) |
| uk | Українська | [uk/description.txt](uk/description.txt) |

Version 1.1.3 adds ten descriptions: Bulgarian, Danish, Estonian, Finnish, Hungarian, Lithuanian, Latvian, Norwegian Bokmål, Portuguese (Portugal) and Swedish. All 21 locales have five localized screenshots each. Promotional banners remain shared across listing languages. Run `npm run store:sync` to validate descriptions and screenshots; add `--text-only` to work with descriptions alone. Crimean Tatar remains an interface language without a separate store description.

## Fields and assets

Screenshot capture rejects black or unreadable images, such as captures from a locked desktop, before replacing an existing file. Unlock the desktop and retry with Chrome visible.

Generate five screenshots for each of the 21 languages with a prepared store description using `npm run store:screenshots -- --overwrite` after preparing a dedicated browser profile. See the [automation guide (Ukrainian)](SCREENSHOTS.uk.md). Captures are 1280 × 800 PNGs including the browser toolbar, real extension popup, and page scrollbar; Linux X11 and GNOME Wayland are supported.

The original eleven locales also have `banner-440x280.svg` and `banner-440x280.png`. Run `npm run store:banners` to generate all eleven from the [Ukrainian SVG](uk/banner-440x280.svg), changing only the translated caption and its line breaks and exporting 440 × 280 PNGs through Inkscape. Requires Inkscape and Ubuntu Light / Medium fonts. Existing outputs are replaced; the Ukrainian source SVG is preserved. Use `--languages en,pl` for selected languages or `--output /tmp/ua-shutdowns-banners` for another output directory. The script checks translated text bounds and PNG dimensions.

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

Upload the extension ZIP, select each supported listing language and paste its description. The manifest references the catalog name and short description. Preserve those catalog values when filling any corresponding fields. Detailed descriptions and screenshots are localized in the dashboard; Privacy practices is a declaration for the extension as a whole, shared across listing languages.

Descriptions link to existing English or Ukrainian documentation and clearly label its language. The public policy is maintained in those two languages. Do not imply that help or policies have additional translations.

The descriptions briefly explain the main features, supported regions, refresh requirements and privacy. Keep the “New in 1.1.*” section cumulative across the 1.1 series in all 21 store languages. For 1.1.3 it adds expanded language support, automatic selection from browser language preferences and improved date and sharing phrases. Do not add a separate list of interface languages; technical details belong in the changelog and developer documentation.

The materials reflect version **1.1.3**. The release materials include 21 descriptions and 105 localized screenshots. GitHub Release includes two separate archives:

- `ua-shutdowns-1.1.3.zip`: upload this extension package on the dashboard’s Package tab.
- `ua-shutdowns-store-1.1.3.zip`: unpack this handoff archive; it contains all 21 descriptions, screenshots, privacy guidance and the complete bilingual release notes. It is not an extension package.

The release extension ZIP is prepared through `scripts/extension-package.cjs --stage`: all language directories are retained, while locale JSON files are compacted without translator `description` fields or placeholder `example` fields. Messages and placeholder `content` values remain unchanged. Repository source files retain descriptions and examples for translators. To prepare files locally, run `node scripts/extension-package.cjs --stage /tmp/ua-shutdowns-release` with an empty directory outside the project.

After uploading the ZIP, compare descriptions with `npm run store:sync -- --preview --text-only`, then save drafts with `npm run store:sync -- --apply --text-only` when ready. The command never submits for review. Check Privacy practices separately; 1.1.3 adds no permissions or host access. Uploading the ZIP does not update listing text or images. See the [sync guide](SYNC.md).

GitHub notes automatically use the preceding published stable GitHub release, rather than the preceding commit or changelog heading. With 1.1.2 as the previous release, 1.1.3 includes only its own changes; an older previous release also includes the intermediate versions. A Web Store release can lag behind GitHub; confirm its published version in the dashboard before updating the listing. Preview the changes with `python3 scripts/release_notes.py 1.1.3 --previous-version 1.1.2`.

Validation: `node scripts/check-locales.cjs` checks catalog completeness, name/summary limits and that each existing store locale has a nonempty description and a matching interface catalog. Review description parity and the store's detailed-description limit when updating materials.

## Publishing update 1.1.3

1. Upload `ua-shutdowns-1.1.3.zip` on the Package tab. The package declares all 22 interface languages, including `_locales/crh`. Check the public Languages field after the upload: its handling of `crh` is controlled by Google and is not confirmed by the availability of a translated description.
2. Run `npm run store:sync -- --preview --text-only` to compare materials, then `npm run store:sync -- --apply --text-only` when ready to save descriptions as drafts.
3. Review the listing preview and the cumulative “New in 1.1.*” sections. The promotional banner is shared across locales; select one prepared variant.
4. Check Privacy practices and the policy link.
5. Submit for review only after release preparation is complete. The sync script does not submit the update.
