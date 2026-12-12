# Chrome Web Store sync

Version 1.1.3 has 21 complete store descriptions and 105 localized screenshots, five per language. `npm run store:sync` validates all these materials locally. Add `--text-only` to validate or sync descriptions alone, leaving dashboard screenshots unchanged.

By default, synchronization processes prepared listing languages in `store/`, not every interface translation. Google-unsupported locales such as `crh` are rejected even with `--languages` or if a matching store folder was created accidentally. The release ZIP retains all interface locale declarations, including `_locales/crh`, and the compiled runtime translations in `i18n-catalogs.js`. This is separate from translating store descriptions. Google controls the public Languages field; confirm recognition of `crh` after uploading the package to a draft.

Use **the same running Chrome profile as the screenshot generator**. Sign into Google and open the extension's **Store listing** tab. The script detects the extension ID, language codes and page controls automatically. Both Ukrainian and English dashboard controls are supported; no selector configuration is required.

Preview without editing or saving:

```bash
npm run store:sync -- --preview
```

The script compares descriptions and localized screenshots, writes `.store-sync/preview.json`, and restores the original language view. It does not reload the page or discard existing form edits. If a new locale is missing from the dashboard, upload the new extension ZIP on the **Package** tab first.

When the release materials are ready, finish existing manual edits and save listing drafts:

```bash
npm run store:sync -- --apply
```

This backs up existing content, updates descriptions and ordered screenshots, saves drafts and verifies persisted data after reloading. It **never submits for review or publishes a release**. Missing package locales stop the operation before any edits. Do not edit the tab or run screenshot capture concurrently.

Live validation covers control discovery, language switching, image uploads and draft saving in the Ukrainian Google dashboard. After saving, the script reads the draft in a temporary tab in the same profile, verifies the description and screenshots, then closes that tab. It does not depend on a visible success notification. The edited form is reloaded only after persisted data has been confirmed.

Useful options after `npm run store:sync --`:

- `--languages uk,en`: selected locales.
- `--text-only`: preserve existing screenshots.
- `--retry-failed` with `--apply`: retry failed, pending or locally changed content.
- `--extension-id ID`: disambiguate multiple open extension listings.
- `--browser-url http://127.0.0.1:9223`: another local CDP port; default is `9222`.
- `--timeout 60`, `--output DIR`: operation timeout and report directory.

Without flags, `npm run store:sync` only validates local text and five 1280 × 800 PNGs per locale. Requirements: Node.js 22+, `npm ci`, installed Chrome/Chromium. No separate Playwright browser is needed for syncing. If the screenshot profile is not running, start it as described in the [Ukrainian setup guide](SYNC.uk.md).

Backups are in `.store-sync/backups/`, progress in `.store-sync/report.json`. The directory is ignored by Git. A failure stops immediately and leaves Chrome open. Resolve or discard unsaved edits before retrying. Backups require manual restoration. Retries skip previously verified unchanged local content; omit `--retry-failed` to recheck remote changes too.

Name and summary come from `_locales` in the extension package. Shared promotional banners and privacy declarations are separate. Promotional tiles cannot be localized; see [Google's listing documentation](https://developer.chrome.com/docs/webstore/cws-dashboard-listing#localize_your_listing).

If Google changes its layout, the built-in adapter fails with a diagnostic error. `--inspect` collects local page diagnostics for maintaining the adapter. Optional `--config PATH` and `sync-adapter.example.json` are developer overrides, not required setup. Image verification reads original images and checks file hashes first. Google's PNG color conversion may pass with identical dimensions and alpha, a maximum RGB channel difference of 12/255 and a mean difference no greater than 0.25; both limits must pass. Custom adapters require exact pixels by default. An interrupted upload preserves the correct image prefix and replaces only the remaining gallery entries.

`npm test` runs logic checks. `npm run test:store-sync` runs local browser tests, including automatic discovery, preview without writes, draft saving and submission isolation. These tests never connect to Google. They use system Chrome or Playwright Chromium; set `STORE_SYNC_TEST_BROWSER` for another executable.
