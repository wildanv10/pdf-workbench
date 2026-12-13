import { describe, expect, it } from 'vitest';
import { assignColors, PAGE_COLORS } from '../src/lib/colors';

const keys = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `a:${i + from}`);
const distinct = (m: Map<string, number>) => new Set(m.values()).size;

describe('file colors', () => {
  it('has 8 different colors', () => {
    expect(new Set(PAGE_COLORS).size).toBe(8);
  });
  it('never repeats a color with 8 files or fewer', () => {
    for (let n = 1; n <= 8; n++) expect(distinct(assignColors(keys(n), new Map()))).toBe(n);
  });
  it('keeps colors when files are reordered', () => {
    const first = assignColors(keys(5), new Map());
    expect(assignColors(keys(5).reverse(), first)).toEqual(first);
  });
  it('resolves clashes left over from a longer file list', () => {
    const all = assignColors(keys(16), new Map());
    const left = ['a:0', 'a:8', 'a:1'];
    expect(distinct(assignColors(left, all))).toBe(3);
  });
});
