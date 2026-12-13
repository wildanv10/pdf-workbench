import { PDFDocument, PDFName, PDFPageLeaf, StandardFonts } from 'pdf-lib';
import { expect, it } from 'vitest';
import { buildPdf } from '../src/lib/pdfExport';

// Page widths identify which source page ended up where.
async function sample(widths: number[]) {
  const pdf = await PDFDocument.create();
  widths.forEach((w) => pdf.addPage([w, 500]));
  return pdf.save();
}

it('merges and extracts pages in workbench order', async () => {
  const files: Record<string, Uint8Array> = { a: await sample([101, 102, 103]), b: await sample([201]) };
  const out = await buildPdf(
    [{ doc: 'a', index: 2 }, { doc: 'b', index: 0 }, { doc: 'a', index: 0 }],
    (id) => files[id],
  );
  const result = await PDFDocument.load(out);
  expect(result.getPages().map((p) => p.getWidth())).toEqual([103, 201, 101]);
});

it('does not smuggle a left-out page into the file through a link', async () => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const first = pdf.addPage([101, 500]);
  const secret = pdf.addPage([102, 500]);
  secret.drawText('SECRET', { x: 10, y: 10, font });
  const link = pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], Dest: [secret.ref, 'Fit'] });
  first.node.set(PDFName.of('Annots'), pdf.context.obj([pdf.context.register(link)]));
  const bytes = await pdf.save();

  const result = await PDFDocument.load(await buildPdf([{ doc: 'a', index: 0 }], () => bytes));
  const pages = result.context.enumerateIndirectObjects().map(([, o]) => o).filter((o) => o instanceof PDFPageLeaf);
  expect(pages.filter((p) => p.Contents())).toHaveLength(0); // the first page is blank, the secret one must be gone
});
