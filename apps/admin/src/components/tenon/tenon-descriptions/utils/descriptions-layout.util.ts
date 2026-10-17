export type TenonDescriptionsColumnCount = 1 | 2 | 3 | 4;
// Tailwind's container scale, so a map reads like the `@sm:` … `@7xl:` container variants.
export type TenonDescriptionsBreakpoint = "base" | (typeof CONTAINER_SCALE)[number][0];
export type TenonDescriptionsColumns =
  | TenonDescriptionsColumnCount
  | Partial<Record<TenonDescriptionsBreakpoint, TenonDescriptionsColumnCount>>;

// Container widths in rem, smallest first, as Tailwind's `--container-*` theme defines them.
const CONTAINER_SCALE = [
  ["3xs", 16],
  ["2xs", 18],
  ["xs", 20],
  ["sm", 24],
  ["md", 28],
  ["lg", 32],
  ["xl", 36],
  ["2xl", 42],
  ["3xl", 48],
  ["4xl", 56],
  ["5xl", 64],
  ["6xl", 72],
  ["7xl", 80],
] as const;
// A cell narrower than this stacks its label above its value; automatic columns never go below it.
export const DESCRIPTIONS_CELL_MIN_REM = 20;
// The gap between columns, and between a label track and its value track (Tailwind `gap-x-6`).
export const DESCRIPTIONS_GAP_REM = 1.5;

// A number is a maximum: a column drops whenever each would be narrower than 20rem, so k columns
// need k·20rem + (k−1)·1.5rem. A map sets the count from the largest breakpoint the width reaches.
export function getColumnCount(columns: TenonDescriptionsColumns, widthRem: number) {
  if (typeof columns === "number") {
    const fitting = Math.floor(
      (widthRem + DESCRIPTIONS_GAP_REM) / (DESCRIPTIONS_CELL_MIN_REM + DESCRIPTIONS_GAP_REM),
    );
    return Math.max(1, Math.min(columns, fitting));
  }
  let count: number = columns.base ?? 1;
  for (const [breakpoint, size] of CONTAINER_SCALE) {
    const value = columns[breakpoint];
    if (value !== undefined && widthRem >= size) {
      count = value;
    }
  }
  return count;
}

// The width of one column's cell (label, gap and value) in the width's unit.
export function getCellWidth(width: number, count: number, gap: number) {
  return (width - (count - 1) * gap) / count;
}

// Spans clamp to the active count and "full" takes the row. Placement mirrors CSS auto-placement,
// where an item that does not fit the rest of a row starts the next one; first-row items draw no
// hairline above them.
export function placeItems(spans: readonly (number | "full" | undefined)[], count: number) {
  let column = 0;
  let row = 0;
  return spans.map((requested = 1) => {
    const span = requested === "full" ? count : Math.min(Math.max(1, requested), count);
    if (column + span > count) {
      row += 1;
      column = 0;
    }
    const placed = { span, isFirstRow: row === 0 };
    column += span;
    if (column >= count) {
      row += 1;
      column = 0;
    }
    return placed;
  });
}

// One label/value track pair per column. Every automatic label track takes the block's widest
// measured label, in pixels, up to a share of a cell: 40% while labels wrap, 60% while they stay
// on one line. Equal label tracks give every cell the width getCellWidth computes and align labels
// across rows and columns; until measured, each column fits its own labels.
export function getGridTemplate(
  count: number,
  label: { hasTrack: boolean; width?: string; widest?: number; share: number },
) {
  if (!label.hasTrack) {
    return `repeat(${count}, minmax(0, 1fr))`;
  }
  const cap = `calc((100% - ${(count - 1) * DESCRIPTIONS_GAP_REM}rem) / ${count} * ${label.share})`;
  const automatic =
    label.widest === undefined ? `fit-content(${cap})` : `min(${label.widest}px, ${cap})`;
  return `repeat(${count}, ${label.width ?? automatic} minmax(0, 1fr))`;
}
