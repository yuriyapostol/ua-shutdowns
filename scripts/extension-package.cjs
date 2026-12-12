'use strict';

const { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } = require('node:fs');
const { join, resolve, dirname, sep } = require('node:path');
const { runtimeMessages, runtimeCalendar } = require('./locale-runtime.cjs');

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

function stageExtension(destination, root = projectRoot) {
  destination = resolve(destination);
  root = resolve(root);
  if (destination === root || destination.startsWith(root + sep) || root.startsWith(destination + sep)) {
    throw new Error('Stage directory must be outside the project tree');
  }
  if (existsSync(destination) && readdirSync(destination).length) throw new Error('Stage directory must be empty');
  const files = extensionFiles(root);
  mkdirSync(destination, { recursive: true });
  for (const file of files) {
    const target = join(destination, file);
    mkdirSync(dirname(target), { recursive: true });
    const localeFile = file.match(/^_locales\/[^/]+\/(messages|calendar)\.json$/);
    if (localeFile) {
      const source = JSON.parse(readFileSync(join(root, file), 'utf8'));
      const data = localeFile[1] === 'messages' ? runtimeMessages(source) : runtimeCalendar(source);
      writeFileSync(target, JSON.stringify(data) + '\n');
    } else {
      copyFileSync(join(root, file), target);
    }
  }
  return files;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (!args.length) console.log(JSON.stringify(extensionFiles()));
  else if (args.length === 2 && args[0] === '--stage') console.log(JSON.stringify(stageExtension(args[1])));
  else throw new Error('Usage: node scripts/extension-package.cjs [--stage DIRECTORY]');
}
module.exports = { extensionFiles, stageExtension };
