import { expect, it } from "vite-plus/test";

import { splitHighlight } from "./search-highlight.util.ts";

it("finds whole literal case-insensitive non-overlapping keyword matches", () => {
  expect(splitHighlight("Sam SAM sam", "sAm")).toStrictEqual([
    { text: "Sam", start: 0, highlight: true },
    { text: " ", start: 3, highlight: false },
    { text: "SAM", start: 4, highlight: true },
    { text: " ", start: 7, highlight: false },
    { text: "sam", start: 8, highlight: true },
  ]);
  expect(splitHighlight("A%_B%_C", "%_")).toStrictEqual([
    { text: "A", start: 0, highlight: false },
    { text: "%_", start: 1, highlight: true },
    { text: "B", start: 3, highlight: false },
    { text: "%_", start: 4, highlight: true },
    { text: "C", start: 6, highlight: false },
  ]);
  expect(splitHighlight("aaa", "aa")).toStrictEqual([
    { text: "aa", start: 0, highlight: true },
    { text: "a", start: 2, highlight: false },
  ]);
  for (const [text, keyword] of [
    ["plain", ""],
    ["text", "missing"],
    ["İstanbul", "stan"],
    ["istanbul", "İ"],
  ]) {
    expect(splitHighlight(text ?? "", keyword ?? "")).toStrictEqual([
      { text, start: 0, highlight: false },
    ]);
  }
});
