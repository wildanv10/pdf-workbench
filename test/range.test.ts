import { describe, expect, it } from 'vitest';
import { formatRange, parseRange } from '../src/lib/range';

describe('page range', () => {
  it('formats runs', () => {
    expect(formatRange([5, 1, 2, 3, 8, 9])).toBe('1-3, 5, 8-9');
    expect(formatRange([])).toBe('');
  });
  it('parses lists and ranges', () => {
    expect(parseRange('1-3, 5', 10)).toEqual({ positions: [1, 2, 3, 5], invalid: false });
  });
  it('tolerates a half-typed range', () => {
    expect(parseRange('2, 4-', 10)).toEqual({ positions: [2, 4], invalid: false });
    expect(parseRange('2,', 10)).toEqual({ positions: [2], invalid: false });
  });
  it('flags bad parts but keeps the good ones', () => {
    expect(parseRange('1, 99, x, 5-3', 10)).toEqual({ positions: [1], invalid: true });
    expect(parseRange('0', 10).invalid).toBe(true);
  });
});
