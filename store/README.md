# Chrome Web Store materials

**English** · [Українська](README.uk.md)

Detailed listing descriptions cover every interface language shipped in version 1.1.2. They are plain text for pasting into the Developer Dashboard; repository changes do not update the store automatically.

Do not repeat the extension name as the first line of the detailed description: the store displays it separately from `extension_name`. Start with the explanation of what the extension helps users do.

Browser sync uses the running screenshot Chrome profile and automatically detects the extension and dashboard controls. `npm run store:sync -- --preview --text-only` compares content without edits; `--apply --text-only` saves and verifies drafts without submitting for review. No manual selector setup is required. See the [quick guide](SYNC.md).

Promotional banners are shared across locales in Chrome Web Store. The translated banners below are alternatives; choose one shared banner. Descriptions and screenshots can be localized.

| Locale | Language | Detailed description |
| --- | --- | --- |
| cs | Čeština | [cs/description.txt](cs/description.txt) |
| de | Deutsch | [de/description.txt](de/description.txt) |
| en | English | [en/description.txt](en/description.txt) |
| es | Español | [es/description.txt](es/description.txt) |
| fr | Français | [fr/description.txt](fr/description.txt) |
| it | Italiano | [it/description.txt](it/description.txt) |
| nl | Nederlands | [nl/description.txt](nl/description.txt) |
| pl | Polski | [pl/description.txt](pl/description.txt) |
| ro | Română | [ro/description.txt](ro/description.txt) |
| sk | Slovenčina | [sk/description.txt](sk/description.txt) |
| uk | Українська | [uk/description.txt](uk/description.txt) |

## Fields and assets

Screenshot capture rejects black or unreadable images, such as captures from a locked desktop, before replacing an existing file. Unlock the desktop and retry with Chrome visible.

Generate five screenshots per language with `npm run store:screenshots -- --overwrite` after preparing a dedicated browser profile. See the [automation guide (Ukrainian)](SCREENSHOTS.uk.md). Captures are 1280 × 800 PNGs including the browser toolbar, real extension popup, and page scrollbar; Linux X11 and GNOME Wayland are supported.

Each locale also has `banner-440x280.svg` and `banner-440x280.png`. Run `npm run store:banners` to generate all eleven from the [Ukrainian SVG](uk/banner-440x280.svg), changing only the translated caption and its line breaks and exporting 440 × 280 PNGs through Inkscape. Requires Inkscape and Ubuntu Light / Medium fonts. Existing outputs are replaced; the Ukrainian source SVG is preserved. Use `--languages en,pl` for selected languages or `--output /tmp/ua-shutdowns-banners` for another output directory. The script checks translated text bounds and PNG dimensions.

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

Upload the extension ZIP, select each supported listing language and paste its description. The manifest references the catalog name and short description. Preserve those catalog values when filling any corresponding fields. Detailed descriptions and screenshots are localized in the dashboard; Privacy practices is a declaration for the extension as a whole, rather than eleven separate translations.

Descriptions link to existing English or Ukrainian documentation and clearly label its language. The public policy is maintained in those two languages. Do not imply that help or policies have additional translations.

The descriptions briefly explain the main features, supported regions, refresh requirements and privacy. The “New in 1.1.*” section keeps the user-facing changes from 1.1.0 and adds loading indicators, address editing fixes and reconnection to existing DTEK pages from 1.1.2. Keep this section cumulative for the 1.1 series in all eleven languages; technical details belong in the changelog and developer documentation.

The materials reflect version **1.1.2**. Existing screenshots are retained for this release; do not regenerate or upload replacements. GitHub Release includes two separate archives:

- `ua-shutdowns-1.1.2.zip`: upload this extension package on the dashboard’s Package tab.
- `ua-shutdowns-store-1.1.2.zip`: unpack this handoff archive; it contains all eleven descriptions, screenshots, privacy guidance and the complete bilingual release notes. It is not an extension package.

After uploading the ZIP, compare descriptions with `npm run store:sync -- --preview --text-only`, then save drafts with `npm run store:sync -- --apply --text-only` when ready. The command never submits for review. Check Privacy practices separately; 1.1.2 adds no permissions or host access. Automatic refresh may open a temporary background DTEK tab and close it after updating; a tab the user activates stays open. Session storage also retains unfinished address forms and update notices; see the updated privacy guidance. Uploading the ZIP does not update listing text or images. See the [sync guide](SYNC.md).

GitHub notes automatically use the preceding published stable GitHub release, rather than the preceding commit or changelog heading. With 1.1.1 as the previous release, 1.1.2 includes only its own changes; an older previous release also includes the intermediate versions. A Web Store release can lag behind GitHub; confirm its published version in the dashboard before updating the listing. Preview any needed range with `python3 scripts/release_notes.py 1.1.2 --previous-version 1.1.1`.

Validation: `node scripts/check-locales.cjs` checks catalog completeness, name/summary limits and that each existing store locale has a nonempty description and a matching interface catalog. When adding a language, review description parity and the store's detailed-description limit as well.

## Publishing update 1.1.2

1. Upload `ua-shutdowns-1.1.2.zip` on the Package tab. The package includes all eleven supported languages.
2. Run `npm run store:sync -- --preview --text-only` to compare materials, then `npm run store:sync -- --apply --text-only` when ready to save descriptions as drafts.
3. Review the listing preview and the “New in 1.1.*” sections. The promotional banner is shared across locales; select one prepared variant.
4. Check Privacy practices and the policy link. No new permissions or host access were added; the policy documents temporary background tabs and unfinished address forms.
5. Submit for review only after release preparation is complete. The sync script does not submit the update.

The “New in 1.1.*” section keeps all previous 1.1.0 items and adds loading indicators, address editing fixes and reconnection to existing DTEK pages in 1.1.2. Exclude assumptions about problem causes, minor visual changes and technical details. Describe confirmed changes fully in the changelogs.
