import { expect, it } from "vite-plus/test";

import {
  getCellWidth,
  getColumnCount,
  getGridTemplate,
  placeItems,
} from "./descriptions-layout.util.ts";

const MAP = { base: 1, "2xl": 2, "5xl": 3 } as const;
// Pixel widths at the default 16px root, as the approved preview measured them.
const rem = (pixels: number) => pixels / 16;

it.each([
  [3, 1008, 3],
  [3, 1007, 2],
  [3, 800, 2],
  [3, 664, 2],
  [3, 663, 1],
  [3, 360, 1],
  [3, 0, 1],
  [2, 1200, 2],
  [4, 1352, 4],
  [4, 1351, 3],
] as const)("automatic columns: at most %i at %ipx gives %i", (maximum, width, expected) => {
  expect(getColumnCount(maximum, rem(width))).toBe(expected);
});

it.each([
  [0, 1],
  [671, 1],
  [672, 2],
  [1023, 2],
  [1024, 3],
  [1600, 3],
] as const)("mapped columns on the container scale: %ipx gives %i", (width, expected) => {
  expect(getColumnCount(MAP, rem(width))).toBe(expected);
});

it("starts a map from base, or one column without it", () => {
  expect(getColumnCount({ md: 2 }, rem(447))).toBe(1);
  expect(getColumnCount({ md: 2 }, rem(448))).toBe(2);
  expect(getColumnCount({ base: 2 }, 0)).toBe(2);
});

it("measures one column's cell, including its label and value tracks", () => {
  expect(getCellWidth(320, 1, 24)).toBe(320);
  expect(getCellWidth(800, 2, 24)).toBe(388);
  expect(getCellWidth(1070, 3, 24)).toBeCloseTo(340.67, 2);
});

it("clamps spans to the active count and moves an item that does not fit to the next row", () => {
  const twoColumns = placeItems([1, 1, 3, 1, "full", undefined], 2);
  expect(twoColumns).toStrictEqual([
    { span: 1, isFirstRow: true },
    { span: 1, isFirstRow: true },
    { span: 2, isFirstRow: false },
    { span: 1, isFirstRow: false },
    { span: 2, isFirstRow: false },
    { span: 1, isFirstRow: false },
  ]);
  expect(placeItems([1, "full", 2], 3).map((item) => item.isFirstRow)).toStrictEqual([
    true,
    false,
    false,
  ]);
  expect(placeItems([1, 1], 1).map((item) => item.isFirstRow)).toStrictEqual([true, false]);
  expect(placeItems([0], 3)).toStrictEqual([{ span: 1, isFirstRow: true }]);
});

it("builds label/value track pairs with an automatic, fixed or absent label track", () => {
  expect(getGridTemplate(3, { hasTrack: true, share: 0.4 })).toBe(
    "repeat(3, fit-content(calc((100% - 3rem) / 3 * 0.4)) minmax(0, 1fr))",
  );
  expect(getGridTemplate(1, { hasTrack: true, share: 0.6 })).toBe(
    "repeat(1, fit-content(calc((100% - 0rem) / 1 * 0.6)) minmax(0, 1fr))",
  );
  expect(getGridTemplate(2, { hasTrack: true, width: "10rem", share: 0.4 })).toBe(
    "repeat(2, 10rem minmax(0, 1fr))",
  );
  expect(getGridTemplate(2, { hasTrack: true, width: "10rem", widest: 120, share: 0.4 })).toBe(
    "repeat(2, 10rem minmax(0, 1fr))",
  );
  expect(getGridTemplate(2, { hasTrack: false, width: "10rem", share: 0.4 })).toBe(
    "repeat(2, minmax(0, 1fr))",
  );
});

it("gives every column one measured label track, capped at its share of a cell", () => {
  // Each column's label and value tracks then add up to the same cell width.
  expect(getGridTemplate(3, { hasTrack: true, widest: 96, share: 0.4 })).toBe(
    "repeat(3, min(96px, calc((100% - 3rem) / 3 * 0.4)) minmax(0, 1fr))",
  );
  expect(getGridTemplate(1, { hasTrack: true, widest: 0, share: 0.6 })).toBe(
    "repeat(1, min(0px, calc((100% - 0rem) / 1 * 0.6)) minmax(0, 1fr))",
  );
});
