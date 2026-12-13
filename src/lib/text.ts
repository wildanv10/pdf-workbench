export interface TextItem {
  str: string;
  x: number;
  /** PDF coordinates: larger is higher on the page. */
  y: number;
  size: number;
  width: number;
  eol: boolean;
}

export interface Line {
  text: string;
  y: number;
  size: number;
}

export interface PageText {
  docName: string;
  pageNumber: number;
  lines: Line[];
  /** Text recognized from the page image, when it had no usable text of its own. */
  ocr?: string;
}

export function toLines(items: TextItem[]): Line[] {
  const lines: Line[] = [];
  let line: Line | null = null;
  let end = 0;
  for (const item of items) {
    const str = item.str.trim();
    if (str) {
      if (!line || Math.abs(item.y - line.y) > line.size * 0.5) {
        line = { text: str, y: item.y, size: item.size };
        lines.push(line);
      } else {
        const gap = item.x - end;
        // A wide gap usually means table columns or a label and its value.
        const joint = gap > line.size * 2 ? ' | ' : gap > line.size * 0.15 || /^\s/.test(item.str) ? ' ' : '';
        line.text += joint + str;
        line.size = Math.max(line.size, item.size);
      }
      end = item.x + item.width;
    }
    if (item.eol) line = null;
  }
  return lines;
}

/** A page with hardly any text is most likely a scan, perhaps with a stamped header. */
export const needsOcr = (lines: Line[]) => lines.map((l) => l.text).join('').replace(/\s/g, '').length < 25;

const header = (p: PageText) => `${p.docName}, page ${p.pageNumber}`;

export function toPlainText(pages: PageText[]): string {
  return pages
    .map((p) => `===== ${header(p)} =====\n${p.ocr || p.lines.map((l) => l.text).join('\n') || '[no text on this page]'}`)
    .join('\n\n') + '\n';
}

/** The font size that carries the most characters. */
function bodySize(pages: PageText[]): number {
  const count = new Map<number, number>();
  for (const p of pages)
    for (const l of p.lines) {
      const size = Math.round(l.size * 2) / 2;
      count.set(size, (count.get(size) ?? 0) + l.text.length);
    }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12;
}

/** Drops page numbers, and headers or footers after their first appearance. */
function trimRepeats(pages: PageText[]): PageText[] {
  const edges = (p: PageText) => new Set([p.lines[0]?.text, p.lines.at(-1)?.text].filter(Boolean) as string[]);
  const count = new Map<string, number>();
  const total = new Map<string, number>();
  for (const p of pages) {
    total.set(p.docName, (total.get(p.docName) ?? 0) + 1);
    for (const t of edges(p)) count.set(`${p.docName}\n${t}`, (count.get(`${p.docName}\n${t}`) ?? 0) + 1);
  }
  const seen = new Set<string>();
  return pages.map((p) => ({
    ...p,
    lines: p.lines.filter((l, i) => {
      if (i !== 0 && i !== p.lines.length - 1) return true;
      if (/^page\s+\d+(\s*(of|\/)\s*\d+)?$/i.test(l.text) || l.text === String(p.pageNumber)) return false;
      const key = `${p.docName}\n${l.text}`;
      const n = count.get(key) ?? 0;
      if (n < 3 || n < total.get(p.docName)! * 0.6) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  }));
}

function body(lines: Line[], base: number): string {
  const blocks: string[] = [];
  let prev: Line | null = null;
  let open = false; // whether the last block can take a wrapped line
  for (const l of lines) {
    const bullet = l.text.match(/^[•◦▪‣·●]\s*(.*)$/);
    const heading = !bullet && l.size >= base * 1.25 && l.text.length < 120;
    const cells = l.text.includes(' | ');
    const near = prev !== null && prev.y > l.y && prev.y - l.y <= l.size * 1.7 && Math.abs(prev.size - l.size) < 1;
    if (heading) blocks.push(`### ${l.text}`);
    else if (bullet) blocks.push(`- ${bullet[1]}`);
    else if (cells) blocks.push(l.text);
    else if (open && near) blocks[blocks.length - 1] += (blocks.at(-1)!.endsWith('-') ? '' : ' ') + l.text;
    else blocks.push(l.text);
    open = !heading && !cells;
    prev = l;
  }
  return blocks.join('\n\n');
}

// Line breaks are kept: receipts, forms and tables depend on them.
const recognized = (text: string) => `_Recognized from an image, may contain mistakes:_\n\n${text}`;

/** Compact Markdown with a marker per page, so an AI can cite where things came from. */
export function toMarkdown(pages: PageText[], title: string): string {
  const base = bodySize(pages);
  const sections = trimRepeats(pages).map(
    (p) => `## ${header(p)}\n\n${p.ocr ? recognized(p.ocr) : body(p.lines, base) || '_No text on this page (possibly a scan or image)._'}`,
  );
  return `# ${title}\n\n${sections.join('\n\n')}\n`;
}

/** Rough rule of thumb for English text: 4 characters per token. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);
