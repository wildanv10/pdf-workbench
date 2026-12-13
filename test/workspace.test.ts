import { describe, expect, it } from 'vitest';
import { keyOf, type PageRef } from '../src/lib/types';
import { groupByDocs, movePages, removedPages, restorePages } from '../src/lib/workspace';

const refs = (s: string): PageRef[] => s.split(' ').map((t) => ({ doc: t[0], index: Number(t.slice(1)) }));
const show = (p: PageRef[]) => p.map((r) => r.doc + r.index).join(' ');

describe('restorePages', () => {
  it('puts a page back after its earlier neighbour', () => {
    expect(show(restorePages(refs('a0 a2 b0'), 'a', [1]))).toBe('a0 a1 a2 b0');
  });
  it('puts a first page before the next one of the same file', () => {
    expect(show(restorePages(refs('b0 a1'), 'a', [0]))).toBe('b0 a0 a1');
  });
  it('appends when the file has no pages left, without duplicates', () => {
    expect(show(restorePages(refs('b0'), 'a', [1, 0]))).toBe('b0 a0 a1');
    expect(show(restorePages(refs('a0'), 'a', [0]))).toBe('a0');
  });
});

describe('movePages', () => {
  it('moves several pages together', () => {
    const moving = new Set(refs('a0 a2').map(keyOf));
    expect(show(movePages(refs('a0 a1 a2 a3'), moving, 'a:3', true))).toBe('a1 a3 a0 a2');
  });
  it('ignores a drop onto itself', () => {
    const pages = refs('a0 a1');
    expect(movePages(pages, new Set(['a:0']), 'a:0', true)).toBe(pages);
  });
});

it('groups pages by file order', () => {
  expect(show(groupByDocs(refs('a0 b0 a1'), ['b', 'a']))).toBe('b0 a0 a1');
});

it('lists removed pages in library order', () => {
  const docs = [{ id: 'b', pageCount: 2 }, { id: 'a', pageCount: 2 }];
  expect(show(removedPages(refs('a1 b0'), docs))).toBe('b1 a0');
});
