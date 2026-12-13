import { keyOf, type PageRef } from './types';

/** Puts removed pages back next to their neighbours from the same document. */
export function restorePages(pages: PageRef[], doc: string, indices: number[]): PageRef[] {
  const out = [...pages];
  for (const index of [...indices].sort((a, b) => a - b)) {
    if (out.some((p) => p.doc === doc && p.index === index)) continue;
    let at = out.findLastIndex((p) => p.doc === doc && p.index < index) + 1;
    if (!at) {
      const next = out.findIndex((p) => p.doc === doc && p.index > index);
      at = next < 0 ? out.length : next;
    }
    out.splice(at, 0, { doc, index });
  }
  return out;
}

export function movePages(pages: PageRef[], moving: Set<string>, target: string, after: boolean): PageRef[] {
  if (moving.has(target)) return pages;
  const moved = pages.filter((p) => moving.has(keyOf(p)));
  const rest = pages.filter((p) => !moving.has(keyOf(p)));
  const at = rest.findIndex((p) => keyOf(p) === target);
  if (at < 0) return pages;
  rest.splice(at + (after ? 1 : 0), 0, ...moved);
  return rest;
}

export const groupByDocs = (pages: PageRef[], order: string[]): PageRef[] =>
  order.flatMap((id) => pages.filter((p) => p.doc === id));

/** Every stored page that is not on the workbench, in library order. */
export function removedPages(pages: PageRef[], docs: { id: string; pageCount: number }[]): PageRef[] {
  const present = new Set(pages.map(keyOf));
  return docs.flatMap((d) =>
    Array.from({ length: d.pageCount }, (_, index) => ({ doc: d.id, index })).filter((p) => !present.has(keyOf(p))),
  );
}
