/**
 * Splits a title into [plain, accent] so its end can be highlighted in the
 * accent colour (the style of the first site: "VOTRE CONFORT / THERMIQUE").
 * The text itself is never changed, only where the colour starts:
 * after the last comma when there is one, otherwise the last word (or the
 * last two when the last one is very short).
 */
export function splitAccent(title: string): [string, string] {
  const t = title.trim();
  const comma = Math.max(t.lastIndexOf(','), t.lastIndexOf('،'));
  if (comma > 0 && comma < t.length - 1) {
    return [t.slice(0, comma + 1), t.slice(comma + 1).trim()];
  }
  const words = t.split(/\s+/);
  if (words.length < 2) return ['', t];
  const take = words.length > 2 && words[words.length - 1]!.replace(/[.!?]/g, '').length <= 3 ? 2 : 1;
  return [words.slice(0, -take).join(' '), words.slice(-take).join(' ')];
}
