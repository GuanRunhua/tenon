// Groups of four keep a generated password readable while it is typed elsewhere. Any text can be
// grouped, so grouping counts graphemes and never splits an emoji or a flag.
export function groupInFours(value: string) {
  const graphemes = Array.from(new Intl.Segmenter().segment(value), ({ segment }) => segment);
  return graphemes
    .map((grapheme, index) => (index > 0 && index % 4 === 0 ? ` ${grapheme}` : grapheme))
    .join("");
}
