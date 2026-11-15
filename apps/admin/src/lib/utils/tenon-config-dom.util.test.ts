import { readFileSync } from "node:fs";

import { expect, it } from "vite-plus/test";

import {
  BRAND_ONLY_SLOTS,
  COLOR_ROLES,
  MATERIALS,
  ROLE_SLOTS,
  WRITER_TOKENS,
} from "#/lib/theme/theme.constants.ts";

import { getTenonConfigCss } from "./tenon-config-dom.util.ts";
import { DEFAULT_TENON_CONFIG, deriveConfigColors } from "./tenon-config.util.ts";

const DEFAULT_CSS = getTenonConfigCss(
  DEFAULT_TENON_CONFIG,
  deriveConfigColors(DEFAULT_TENON_CONFIG),
);
// Whether a published name is a private paired value, which only the generated stylesheet reads.
const isPaired = (name: string) => /-(?:light|dark)$/.test(name);

it("keeps the static defaults equal to the default configuration's published values", async () => {
  // The formatter drops trailing decimal zeroes; the rendered colours are the same.
  const trimTrailingZeros = (value: string) =>
    value.replace(/(\d+)\.(\d*?)0+(?![0-9])/g, (_, whole: string, fraction: string) =>
      fraction ? `${whole}.${fraction}` : whole,
    );
  const sheet = [
    "/* Generated from DEFAULT_TENON_CONFIG by lib/utils/tenon-config-dom.util.test.ts; refresh it",
    "   with `vp test run -u src/lib/utils/tenon-config-dom.util.test.ts`. */",
    ":root {",
    ...Object.entries(DEFAULT_CSS).map(
      ([name, value]) => `  ${name}: ${trimTrailingZeros(value)};`,
    ),
    "}",
    "",
  ].join("\n");
  await expect(sheet).toMatchFileSnapshot("../theme/styles/theme-defaults.gen.css");
});

it("publishes exactly the private values the generated stylesheet reads, and the listed writer tokens", () => {
  const generated = readFileSync(new URL("../theme/styles/theme.gen.css", import.meta.url), "utf8");
  const read = new Set(
    [...generated.matchAll(/var\((--tn-[\w-]+)\)/g)].flatMap(([, name = ""]) =>
      isPaired(name) ? [name] : [],
    ),
  );
  const expected = [
    ...COLOR_ROLES.flatMap((role) =>
      (role === "brand" ? [...ROLE_SLOTS, ...BRAND_ONLY_SLOTS] : ROLE_SLOTS).map(
        (slot) => `--tn-${role}-${slot}`,
      ),
    ),
    ...Object.keys(MATERIALS).map((material) => `--tn-${material}`),
  ]
    .flatMap((name) => [`${name}-light`, `${name}-dark`])
    .toSorted();
  const names = Object.keys(DEFAULT_CSS);
  expect(names.filter(isPaired).toSorted()).toStrictEqual(expected);
  expect([...read].toSorted()).toStrictEqual(expected);
  expect(names.filter((name) => !isPaired(name)).toSorted()).toStrictEqual(
    ["--radius", ...Object.keys(WRITER_TOKENS)].toSorted(),
  );
});
