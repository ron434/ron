/**
 * Builds the web-ready portrait sizes and the social share cover from the
 * original photo. Usage: node scripts/optimize-images.js [source.jpg]
 */
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'assets');
const SOURCE =
  process.argv[2] || path.join(process.env.USERPROFILE || '', 'Downloads', 'IMG_20261214_154402.jpg');

async function portrait() {
  if (!fs.existsSync(SOURCE)) {
    console.warn(`Portrait source not found (${SOURCE}) — keeping existing assets.`);
    return null;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const widths = [
    [540, 675, 80],
    [810, 1012, 82],
    [1080, 1350, 82],
  ];

  for (const [w, h, quality] of widths) {
    const out = path.join(OUT_DIR, `ron-portrait-${w}.webp`);
    await sharp(SOURCE)
      .rotate()
      .resize(w, h, { fit: 'cover', position: 'centre' })
      .modulate({ saturation: 0.96, brightness: 1.01 })
      .sharpen({ sigma: 0.6 })
      .webp({ quality, effort: 5 })
      .toFile(out);
    console.log(`image ${path.basename(out)} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
  }
  return path.join(OUT_DIR, 'ron-portrait-810.webp');
}

async function ogCover(portraitPath) {
  if (!portraitPath) return;
  const W = 1200;
  const H = 630;
  const paper = '#F4F0E7';
  const ink = '#16211C';

  // Portrait card on the right, gently rounded.
  const pw = 356;
  const ph = 514;
  const px = 778;
  const py = 58;
  const radius = 48;
  const portraitBuf = await sharp(portraitPath)
    .resize(pw, ph, { fit: 'cover', position: 'centre' })
    .png()
    .toBuffer();
  const mask = Buffer.from(
    `<svg width="${pw}" height="${ph}" xmlns="http://www.w3.org/2000/svg"><rect width="${pw}" height="${ph}" rx="${radius}" fill="#fff"/></svg>`
  );
  const roundedPortrait = await sharp(portraitBuf)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();

  const textSvg = Buffer.from(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${W}" height="${H}" fill="${paper}"/>
    <circle cx="1110" cy="70" r="128" fill="#D7E4EF"/>
    <circle cx="740" cy="540" r="104" fill="#EADFCB"/>
    <g fill="none" stroke="${ink}" stroke-opacity="0.16" stroke-width="1.5">
      <path d="M80 112h520"/><path d="M80 556h520"/>
    </g>
    <g font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="3.4" fill="${ink}">
      <text x="82" y="96">LEARN · MAKE · SHARE</text>
    </g>
    <text x="74" y="300" font-family="Georgia, 'Times New Roman', serif" font-size="176" font-weight="700" fill="${ink}">Ron<tspan fill="#C7744F">.</tspan></text>
    <text x="82" y="376" font-family="Georgia, 'Times New Roman', serif" font-size="52" fill="${ink}">I learn. I make.</text>
    <text x="82" y="436" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="52" fill="#55633C">I share.</text>
    <text x="82" y="530" font-family="Segoe UI, Arial, sans-serif" font-size="21" fill="#556057">Skills I've learned &amp; useful files — free for everyone.</text>
  </svg>`);

  const base = await sharp(textSvg).png().toBuffer();
  await sharp(base)
    .composite([
      { input: roundedPortrait, left: px, top: py },
    ])
    .png({ quality: 92 })
    .toFile(path.join(OUT_DIR, 'og-cover.png'));
  console.log('image og-cover.png');
}

(async () => {
  const p = await portrait();
  await ogCover(p);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
