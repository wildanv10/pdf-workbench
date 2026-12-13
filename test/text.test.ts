import { describe, expect, it } from 'vitest';
import { needsOcr, toLines, toMarkdown, toPlainText, type PageText, type TextItem } from '../src/lib/text';

const item = (str: string, x: number, y: number, extra: Partial<TextItem> = {}): TextItem =>
  ({ str, x, y, size: 10, width: str.length * 5, eol: false, ...extra });
const line = (text: string, y: number, size = 10) => ({ text, y, size });

describe('toLines', () => {
  it('joins fragments and marks wide gaps as columns', () => {
    const lines = toLines([item('Total', 0, 100), item('due', 29, 100), item('1,280', 200, 100), item('Next', 0, 80)]);
    expect(lines.map((l) => l.text)).toEqual(['Total due | 1,280', 'Next']);
  });
});

describe('markdown', () => {
  const pages: PageText[] = [1, 2, 3].map((n) => ({
    docName: 'a.pdf',
    pageNumber: n,
    lines: [
      line('ACME Confidential', 800),
      line(`Section ${n}`, 760, 18),
      line('This sentence wraps onto', 730),
      line('a second line.', 718),
      line('• first point', 690),
      line(`Page ${n} of 3`, 20),
    ],
  }));
  const md = toMarkdown(pages, 'doc');

  it('marks pages, headings, paragraphs and bullets', () => {
    expect(md).toContain('## a.pdf, page 2');
    expect(md).toContain('### Section 2');
    expect(md).toContain('This sentence wraps onto a second line.');
    expect(md).toContain('- first point');
  });
  it('keeps a repeated header once and drops page numbers', () => {
    expect(md.match(/ACME Confidential/g)).toHaveLength(1);
    expect(md).not.toContain('of 3');
  });
  it('keeps everything in plain text', () => {
    expect(toPlainText(pages).match(/ACME Confidential/g)).toHaveLength(3);
  });
  it('says so when a page has no text', () => {
    expect(toMarkdown([{ docName: 's.pdf', pageNumber: 1, lines: [] }], 'd')).toContain('No text on this page');
  });
});

it('uses recognized text for scanned pages', () => {
  const page: PageText = { docName: 's.pdf', pageNumber: 1, lines: [line('12', 20)], ocr: 'First line\nwraps.\n\nSecond block.' };
  expect(needsOcr(page.lines)).toBe(true);
  expect(toMarkdown([page], 'd')).toContain('First line\nwraps.\n\nSecond block.');
  expect(toPlainText([page])).toContain('First line\nwraps.');
});
