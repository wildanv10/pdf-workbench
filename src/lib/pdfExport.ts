import { PDFArray, PDFDict, PDFDocument, PDFName, type PDFPage } from 'pdf-lib';
import { keyOf, type PageRef } from './types';

/**
 * Empties the pages that are not being exported. A link or form field on a kept
 * page can point at a left-out one, which would otherwise be copied along,
 * hidden but recoverable, into the new file.
 */
function stripLeftOut(source: PDFDocument, keep: Set<number>) {
  source.getPages().forEach(({ node }, index) => {
    if (keep.has(index)) {
      // Form fields are not carried over, so cut the path to fields on other pages.
      const annots = node.lookup(PDFName.of('Annots'));
      if (!(annots instanceof PDFArray)) return;
      for (let i = 0; i < annots.size(); i++) {
        const annot = annots.lookup(i);
        if (annot instanceof PDFDict && annot.get(PDFName.of('Subtype')) === PDFName.of('Widget'))
          annot.delete(PDFName.of('Parent'));
      }
      return;
    }
    for (const name of ['Contents', 'Annots', 'Thumb', 'B', 'Metadata', 'PieceInfo', 'AA']) node.delete(PDFName.of(name));
    node.set(PDFName.of('Resources'), source.context.obj({}));
  });
}

export async function buildPdf(pages: PageRef[], bytesOf: (doc: string) => Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const out = await PDFDocument.create();
  const copied = new Map<string, PDFPage>();
  // Copy each source in one go so shared fonts and images are stored once.
  for (const doc of new Set(pages.map((p) => p.doc))) {
    const source = await PDFDocument.load(bytesOf(doc), { updateMetadata: false });
    const wanted = pages.filter((p) => p.doc === doc);
    stripLeftOut(source, new Set(wanted.map((p) => p.index)));
    const result = await out.copyPages(source, wanted.map((p) => p.index));
    result.forEach((page, i) => copied.set(keyOf(wanted[i]), page));
  }
  for (const p of pages) out.addPage(copied.get(keyOf(p))!);
  return (await out.save()) as Uint8Array<ArrayBuffer>;
}
