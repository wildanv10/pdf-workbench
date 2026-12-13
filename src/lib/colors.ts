/** Eight clearly different hues, none of them black, white or grey. */
export const PAGE_COLORS = [
  '#e5261f', // red
  '#1f5bea', // blue
  '#12a150', // green
  '#f5c400', // yellow
  '#f97316', // orange
  '#8b2fc9', // purple
  '#ec4899', // pink
  '#06b6d4', // cyan
];

/**
 * A color slot per file. Files keep their color when reordered, and no color
 * repeats while there are 8 files or fewer.
 */
export function assignColors(keys: string[], previous: Map<string, number>): Map<string, number> {
  const share = Math.max(1, Math.ceil(keys.length / PAGE_COLORS.length));
  const used = PAGE_COLORS.map(() => 0);
  const result = new Map<string, number>();
  for (const key of keys) {
    const slot = previous.get(key);
    if (slot !== undefined && used[slot] < share) {
      result.set(key, slot);
      used[slot]++;
    }
  }
  for (const key of keys) {
    if (result.has(key)) continue;
    const slot = used.indexOf(Math.min(...used));
    result.set(key, slot);
    used[slot]++;
  }
  return result;
}
