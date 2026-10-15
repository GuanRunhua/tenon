// Literal, case-insensitive, non-overlapping matches of the whole keyword, as table search's API
// matches and Select's static filter do; length-changing case folds may miss, never misplace, a mark.
export function splitHighlight(text: string, keyword: string) {
  const lowerText = text.toLowerCase();
  const lowerKeyword = keyword.toLowerCase();
  if (!keyword || lowerText.length !== text.length || lowerKeyword.length !== keyword.length) {
    return [{ text, start: 0, highlight: false }];
  }
  const segments: { text: string; start: number; highlight: boolean }[] = [];
  let cursor = 0;
  let start = lowerText.indexOf(lowerKeyword);
  while (start >= 0) {
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), start: cursor, highlight: false });
    }
    cursor = start + keyword.length;
    segments.push({ text: text.slice(start, cursor), start, highlight: true });
    start = lowerText.indexOf(lowerKeyword, cursor);
  }
  if (cursor < text.length || segments.length === 0) {
    segments.push({ text: text.slice(cursor), start: cursor, highlight: false });
  }
  return segments;
}
