'use strict';

const { readdirSync, readFileSync } = require('node:fs');
const { resolve, join, relative } = require('node:path');
const { Script, SourceTextModule } = require('node:vm');
const root = resolve(__dirname, '..');
const files = [];
function visit(directory, recursive = true) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && recursive) visit(path);
    else if (entry.isFile() && /\.(?:js|cjs|mjs)$/.test(entry.name)) files.push(path);
  }
}
visit(root, false);
for (const directory of ['ui', 'scripts', 'tests']) visit(join(root, directory));
for (const file of files.sort()) {
  try {
    const source = readFileSync(file, 'utf8');
    if (file.endsWith('.mjs')) new SourceTextModule(source, { identifier: file });
    else new Script(source, { filename: file });
  } catch (error) {
    console.error(relative(root, file) + ': ' + error.message);
    process.exit(1);
  }
}
console.log(`Checked syntax of ${files.length} JavaScript files.`);
