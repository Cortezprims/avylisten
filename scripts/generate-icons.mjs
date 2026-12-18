// Génération des icônes AVYLISTEN (logo casque + barres audio) en PNG via sharp
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const ICONS = path.join(ROOT, 'public/icons');
fs.mkdirSync(ICONS, { recursive: true });

// Contenu du logo : casque blanc + 3 barres d'égaliseur, centré vers (256, 296)
function content() {
  return `
    <!-- arceau du casque -->
    <path d="M 150 268 a 106 106 0 0 1 212 0" fill="none" stroke="#ffffff" stroke-width="30" stroke-linecap="round"/>
    <!-- oreillettes -->
    <rect x="118" y="258" width="58" height="108" rx="28" fill="#ffffff"/>
    <rect x="336" y="258" width="58" height="108" rx="28" fill="#ffffff"/>
    <!-- barres d'égaliseur -->
    <rect x="218" y="286" width="20" height="48" rx="10" fill="#ffffff" opacity="0.72"/>
    <rect x="246" y="264" width="20" height="88" rx="10" fill="#ffffff"/>
    <rect x="274" y="286" width="20" height="48" rx="10" fill="#ffffff" opacity="0.72"/>`;
}

const defs = `
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#34d399"/>
      <stop offset="0.55" stop-color="#059669"/>
      <stop offset="1" stop-color="#065f46"/>
    </linearGradient>
  </defs>`;

// Icône standard : fond arrondi + contenu
const icon = (contentScale = 1) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  ${defs}
  <rect width="512" height="512" rx="116" fill="url(#g)"/>
  <g transform="translate(256,256) scale(${contentScale}) translate(-256,-256)">
    ${content()}
  </g>
</svg>`;

// Icône maskable : fond plein bord à bord, contenu dans la zone de sécurité
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  ${defs}
  <rect width="512" height="512" fill="url(#g)"/>
  <g transform="translate(256,256) scale(0.78) translate(-256,-256)">
    ${content()}
  </g>
</svg>`;

// Apple touch : fond plein, contenu 82%
const apple = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  ${defs}
  <rect width="512" height="512" fill="url(#g)"/>
  <g transform="translate(256,256) scale(0.82) translate(-256,-256)">
    ${content()}
  </g>
</svg>`;

async function render(svg, out, size) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(out);
  console.log('OK ->', out);
}

await render(icon(), path.join(ICONS, 'icon-192.png'), 192);
await render(icon(), path.join(ICONS, 'icon-512.png'), 512);
await render(maskable, path.join(ICONS, 'maskable-512.png'), 512);
await render(apple, path.join(ICONS, 'apple-touch-icon.png'), 180);
await render(icon(), path.join(ROOT, 'src/app/icon.png'), 512);
await render(apple, path.join(ROOT, 'src/app/apple-icon.png'), 180);
console.log('Toutes les icônes ont été générées.');
