'use strict';

// Documented locale codes used for store-description automation, checked 2026-12-12:
// https://developer.chrome.com/docs/extensions/reference/api/i18n#locales
// This does not filter package declarations or the extension's own language selector.
const locales = new Set(`ar am bg bn ca cs da de el en en_AU en_GB en_US es es_419
et fa fi fil fr gu he hi hr hu id it ja kn ko lt lv ml mr ms nl no pl pt_BR pt_PT
ro ru sk sl sr sv sw ta te th tr uk vi zh_CN zh_TW`.split(/\s+/));

function isChromeStoreLocale(locale) {
  return locales.has(locale);
}

module.exports = { isChromeStoreLocale };
