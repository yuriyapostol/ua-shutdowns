const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { resolve, dirname, posix } = require('node:path');
const { extensionFiles } = require('../scripts/extension-package.cjs');
const root = resolve(__dirname, '..');
const read = file => readFileSync(resolve(root, file), 'utf8');
const files = new Set(extensionFiles());

function included(reference, from = 'manifest.json') {
  if (/^(?:[a-z]+:|#|\/\/)/i.test(reference)) return;
  const path = posix.normalize(posix.join(dirname(from), reference.split(/[?#]/)[0]));
  assert.ok(files.has(path), `${from} references unpackaged asset ${path}`);
}

test('release includes every manifest entry point, popup script and nested stylesheet asset', () => {
  for (const file of files) assert.ok(existsSync(resolve(root, file)), 'Missing package file: ' + file);
  const manifest = JSON.parse(read('manifest.json'));
  included(manifest.background.service_worker);
  included(manifest.action.default_popup);
  for (const icon of Object.values(manifest.icons)) included(icon);
  for (const content of manifest.content_scripts) {
    for (const file of [...(content.js || []), ...(content.css || [])]) included(file);
  }
  for (const file of files) {
    if (file.endsWith('.html')) {
      for (const [, reference] of read(file).matchAll(/(?:src|href)="([^"]+)"/g)) included(reference, file);
    } else if (file.endsWith('.css')) {
      for (const [, reference] of read(file).matchAll(/url\(["']?([^\s"')]+)["']?\)/g)) included(reference, file);
    } else if (/\.(?:js|mjs)$/.test(file) && file !== 'i18n-catalogs.js') {
      const source = read(file);
      for (const [, args] of source.matchAll(/importScripts\(([^)]+)\)/g)) {
        for (const [, reference] of args.matchAll(/["']([^"']+)["']/g)) included(reference, file);
      }
      for (const [, reference] of source.matchAll(/\bimport\s*(?:\(\s*|[^;\n]*?\bfrom\s*|\s*)["']([^"']+)["']/g)) included(reference, file);
    }
  }
});
