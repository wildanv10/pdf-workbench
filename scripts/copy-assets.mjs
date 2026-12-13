// pdf.js and Tesseract load fonts, decoders and language data at runtime.
// Copy them next to the app so nothing is ever fetched from outside.
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';

rmSync('public/pdfjs', { recursive: true, force: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const from = `node_modules/pdfjs-dist/${dir}`;
  if (existsSync(from)) cpSync(from, `public/pdfjs/${dir}`, { recursive: true });
}

rmSync('public/tesseract', { recursive: true, force: true });
mkdirSync('public/tesseract/core', { recursive: true });
mkdirSync('public/tesseract/lang', { recursive: true });
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', 'public/tesseract/worker.min.js');
// The browser picks one of these, depending on what the processor supports.
for (const variant of ['lstm', 'simd-lstm', 'relaxedsimd-lstm']) {
  const file = `tesseract-core-${variant}.wasm.js`;
  copyFileSync(`node_modules/tesseract.js-core/${file}`, `public/tesseract/core/${file}`);
}
for (const lang of ['eng', 'ind']) {
  const file = `${lang}.traineddata.gz`;
  copyFileSync(`node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${file}`, `public/tesseract/lang/${file}`);
}
