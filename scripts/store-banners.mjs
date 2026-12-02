#!/usr/bin/env node
// Localized copies retain the Ukrainian SVG artwork, typography and positions.
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { execFile as execFileCallback } from 'node:child_process';
import { parseArgs, promisify } from 'node:util';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const execFile = promisify(execFileCallback);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const text = {
  uk: ['Графіки', 'відключення', 'світла'],
  cs: ['Rozvrhy', 'výpadků proudu'],
  ro: ['Programele', 'întreruperilor', 'de curent'],
  sk: ['Rozvrhy', 'výpadkov prúdu'],
  nl: ['Schema’s voor', 'stroom-', 'onderbrekingen'],
  de: ['Zeitpläne für', 'Stromausfälle'],
  en: ['Power outage', 'schedules'],
  es: ['Horarios de', 'cortes de luz'],
  fr: ['Horaires des', 'coupures de courant'],
  it: ['Orari delle', 'interruzioni', 'di corrente'],
  pl: ['Harmonogramy', 'wyłączeń prądu']
};

try {
  const { values } = parseArgs({ options: {
    languages: { type: 'string', default: Object.keys(text).join(',') },
    output: { type: 'string', default: join(root, 'store') },
    help: { type: 'boolean', short: 'h' }
  } });
  if (values.help) {
    console.log(`Usage: npm run store:banners -- [--languages uk,en,de] [--output PATH]
Source: store/uk/banner-440x280.svg
Output: <PATH>/<language>/banner-440x280.svg and banner-440x280.png
Default: all supported languages in store/. Existing outputs are replaced.
Requires Inkscape and the Ubuntu Light / Medium fonts used by the source SVG.`);
  } else {
    const languages = [...new Set(values.languages.split(',').map(value => value.trim()))];
    if (languages.some(language => !Object.hasOwn(text, language))) throw new Error('Unsupported banner language.');
    const source = join(root, 'store', 'uk', 'banner-440x280.svg');
    const template = await readFile(source, 'utf8');
    for (const value of text.uk) {
      if (template.split(`>${value}</tspan>`).length !== 2) throw new Error(`Expected one source text span: ${value}`);
    }
    const profile = await mkdtemp(join(tmpdir(), 'ua-shutdowns-inkscape-'));
    const env = { ...process.env, INKSCAPE_PROFILE_DIR: profile };
    try {
      for (const language of languages) {
        const directory = resolve(values.output, language);
        await mkdir(directory, { recursive: true });
        const svg = join(directory, 'banner-440x280.svg');
        const png = join(directory, 'banner-440x280.png');
        const localized = text.uk.reduce((content, value, index) =>
          content.replace(`>${value}</tspan>`, `>${text[language][index] ?? ''}</tspan>`), template);
        // Leave the source SVG untouched, including its formatting and metadata.
        if (svg !== source) await writeFile(svg, localized);
        const { stdout } = await execFile('inkscape', [svg, '--query-id=text25', '--query-x', '--query-y', '--query-width', '--query-height'], { env, timeout: 30000 });
        const bounds = stdout.trim().split(/\s+/).map(Number);
        const [x, y, width, height] = bounds;
        if (bounds.length !== 4 || !bounds.every(Number.isFinite) || x < 0 || y < 0 || x + width > 440 || y + height > 280) {
          throw new Error(`${language}: translated text does not fit the banner: ${stdout.trim()}`);
        }
        await execFile('inkscape', [svg, '--export-area-page', '--export-type=png', '--export-width=440', '--export-height=280', `--export-filename=${png}`], { env, timeout: 30000 });
        const data = await readFile(png);
        if (data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || data.readUInt32BE(16) !== 440 || data.readUInt32BE(20) !== 280) {
          throw new Error(`${language}: expected a 440×280 PNG.`);
        }
        console.log(png);
      }
    } finally { await rm(profile, { recursive: true, force: true }); }
  }
} catch (error) {
  console.error(error.code === 'ENOENT' && error.path === 'inkscape' ? 'Inkscape is required (Ubuntu: sudo apt install inkscape).' : error.message);
  process.exitCode = 1;
}
