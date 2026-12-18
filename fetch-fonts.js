/**
 * Downloads the two typefaces used by the site (Instrument Serif + Manrope)
 * from Google Fonts and stores them locally, so the site never depends on a
 * third-party CDN at runtime.
 */
const fs = require('node:fs');
const path = require('node:path');

const OUT_DIR = path.join(__dirname, '..', 'public', 'assets', 'fonts');
const CSS_URL =
  'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Manrope:wght@200..800&display=swap';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const cssRes = await fetch(CSS_URL, { headers: { 'User-Agent': UA } });
  if (!cssRes.ok) throw new Error(`Google Fonts responded ${cssRes.status}`);
  const css = await cssRes.text();

  // Keep only the basic Latin subsets: English copy needs nothing more.
  const blocks = [...css.matchAll(/\/\*\s*latin\s*\*\/\s*@font-face\s*\{([^}]+)\}/g)].map((m) => m[1]);
  if (!blocks.length) throw new Error('No latin @font-face blocks found in the Google Fonts response.');

  const entries = [];
  for (const block of blocks) {
    const family = (block.match(/font-family:\s*'([^']+)'/) || [])[1];
    const style = (block.match(/font-style:\s*([^;]+);/) || [])[1]?.trim() || 'normal';
    const weight = (block.match(/font-weight:\s*([^;]+);/) || [])[1]?.trim() || '400';
    const url = (block.match(/url\((https:[^)]+)\)/) || [])[1];
    const range = (block.match(/unicode-range:\s*([^;]+);/) || [])[1]?.trim();
    if (!family || !url) continue;

    const slug = `${family.toLowerCase().replace(/\s+/g, '-')}-latin-${weight.replace(/\s+/g, '-')}-${style}.woff2`;
    const target = path.join(OUT_DIR, slug);
    const fontRes = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!fontRes.ok) throw new Error(`Font download failed (${fontRes.status}): ${url}`);
    fs.writeFileSync(target, Buffer.from(await fontRes.arrayBuffer()));
    entries.push({ family, style, weight, file: slug, range });
    console.log(`font  ${slug}`);
  }

  const outCss = entries
    .map(
      (e) => `@font-face {
  font-family: '${e.family}';
  font-style: ${e.style};
  font-weight: ${e.weight};
  font-display: swap;
  src: url('./${e.file}') format('woff2');${e.range ? `\n  unicode-range: ${e.range};` : ''}
}`
    )
    .join('\n\n');

  fs.writeFileSync(path.join(OUT_DIR, 'fonts.css'), `${outCss}\n`);
  console.log(`Wrote fonts.css with ${entries.length} font files.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
