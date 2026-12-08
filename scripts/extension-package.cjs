'use strict';

const { readdirSync } = require('node:fs');
const { join, resolve } = require('node:path');

const projectRoot = resolve(__dirname, '..');
const assetDirectories = ['ui', 'styles', '_locales', 'images', 'fonts', 'vendor'];
const documents = ['LICENSE', 'PRIVACY.md', 'PRIVACY.uk.md', 'README.md', 'README.uk.md',
  'CHANGELOG.md', 'CHANGELOG.uk.md', 'TRANSLATING.md', 'TRANSLATING.uk.md'];

// Keep package discovery shared by release automation and asset checks. Runtime
// files live at the root or in these directories; developer tools stay outside.
function extensionFiles(root = projectRoot) {
  const files = ['manifest.json', ...documents];
  function visit(directory) {
    for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
      const path = directory + '/' + entry.name;
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.push(path);
      else throw new Error('Unsupported extension asset: ' + path);
    }
  }
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isFile() && /\.(?:js|mjs|css|html)$/.test(entry.name)) files.push(entry.name);
  }
  for (const directory of assetDirectories) visit(directory);
  return files.sort();
}

if (require.main === module) console.log(JSON.stringify(extensionFiles()));
module.exports = { extensionFiles };
