// Copie le worker pdf.js dans public/ (chargé via /pdf.worker.min.mjs)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs');
const dest = path.join(__dirname, '..', 'public', 'pdf.worker.min.mjs');
fs.copyFileSync(src, dest);
console.log('Worker pdf.js copié vers public/pdf.worker.min.mjs');
