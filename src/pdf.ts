// The legacy build includes polyfills, so slightly older browsers work too.
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { toLines, type Line, type TextItem } from './lib/text';

GlobalWorkerOptions.workerSrc = workerUrl;
const asset = (dir: string) => new URL(`pdfjs/${dir}/`, document.baseURI).href;

export type Pdf = PDFDocumentProxy;

export const openPdf = (bytes: Uint8Array): Promise<Pdf> =>
  getDocument({
    data: bytes.slice(), // pdf.js takes ownership of the buffer it is given
    cMapUrl: asset('cmaps'),
    standardFontDataUrl: asset('standard_fonts'),
    wasmUrl: asset('wasm'),
    iccUrl: asset('iccs'),
  }).promise;

export async function renderPage(pdf: Pdf, index: number, longEdge: number): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(index + 1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: longEdge / Math.max(base.width, base.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

export async function pageLines(pdf: Pdf, index: number): Promise<Line[]> {
  const content = await (await pdf.getPage(index + 1)).getTextContent();
  const items: TextItem[] = [];
  for (const item of content.items) {
    if (!('str' in item)) continue;
    const [, , c, d, x, y] = item.transform;
    items.push({ str: item.str, x, y, size: Math.hypot(c, d), width: item.width, eol: item.hasEOL });
  }
  return toLines(items);
}
