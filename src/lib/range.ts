/** Positions are 1-based positions in the workbench. */
export function formatRange(positions: number[]): string {
  const sorted = [...new Set(positions)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    while (sorted[i + 1] === sorted[i] + 1) i++;
    parts.push(start === sorted[i] ? `${start}` : `${start}-${sorted[i]}`);
  }
  return parts.join(', ');
}

/** Lenient, so it can run on every keystroke: valid parts apply, the rest is flagged. */
export function parseRange(text: string, total: number): { positions: number[]; invalid: boolean } {
  const positions = new Set<number>();
  let invalid = false;
  for (const part of text.split(',').map((s) => s.trim()).filter(Boolean)) {
    // "3-" is a range still being typed, so it counts as 3.
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+)?)?$/);
    const from = m ? Number(m[1]) : 0;
    const to = m ? Number(m[2] ?? m[1]) : 0;
    if (!m || from < 1 || to > total || from > to) {
      invalid = true;
      continue;
    }
    for (let n = from; n <= to; n++) positions.add(n);
  }
  return { positions: [...positions].sort((a, b) => a - b), invalid };
}
