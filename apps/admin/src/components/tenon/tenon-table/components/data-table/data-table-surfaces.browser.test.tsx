import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { TENON_THEME_PRESETS } from "#/lib/theme/constants/theme-profile.constants.ts";
import { resolveTenonConfig } from "#/lib/utils/tenon-config.util.ts";
import { stopTouchEmulation } from "#test/pointer.ts";
import {
  card,
  cleanupCard,
  dragHandle,
  mountCard,
  resizeHandle,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";

let rootAttributes: { name: string; value: string }[] = [];
beforeEach(async () => {
  rootAttributes = Array.from(document.documentElement.attributes, ({ name, value }) => ({
    name,
    value,
  }));
  await setUpCard();
  // Header cells take the muted fill on hover, so the pointer stays off the page.
  await pointerOff();
});
afterEach(async () => {
  await stopTouchEmulation();
  cleanupCard();
  // The Provider writes its mode class, variables and recipe attributes on the root.
  for (const { name } of Array.from(document.documentElement.attributes)) {
    document.documentElement.removeAttribute(name);
  }
  for (const { name, value } of rootAttributes) {
    document.documentElement.setAttribute(name, value);
  }
});

async function pointerOff() {
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
}
// A colour inside the card, serialized as a cell's computed background is.
function resolveColor(value: string) {
  const probe = document.createElement("div");
  probe.style.backgroundColor = value;
  card.element().append(probe);
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
}
function background(selector: string) {
  return getComputedStyle(table().querySelector(selector) ?? document.body).backgroundColor;
}
// WCAG contrast of two opaque colours, read back as sRGB through a canvas.
function contrast(first: string, second: string) {
  function luminance(color: string) {
    const context = new OffscreenCanvas(1, 1).getContext("2d");
    if (!context) {
      throw new Error("Expected a 2D canvas");
    }
    // A colour the canvas cannot parse leaves the sentinel in place.
    context.fillStyle = "#010203";
    context.fillStyle = color;
    if (context.fillStyle === "#010203") {
      throw new Error(`Expected a canvas colour: ${color}`);
    }
    context.fillRect(0, 0, 1, 1);
    const { data } = context.getImageData(0, 0, 1, 1);
    // A translucent colour's contrast depends on what lies beneath it.
    if (data[3] !== 255) {
      throw new Error(`Expected an opaque colour: ${color}`);
    }
    const [red = 0, green = 0, blue = 0] = Array.from(data.slice(0, 3), (channel) => {
      const value = channel / 255;
      return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }
  const [lighter = 0, darker = 0] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const CASES = Object.entries(TENON_THEME_PRESETS).flatMap(([id, preset]) =>
  (["light", "dark"] as const).map((mode) => ({
    id,
    mode,
    config: resolveTenonConfig(preset, { themeMode: mode }),
  })),
);

it("covers every preset in both modes", () => {
  expect(CASES).toHaveLength(8);
});

it.each(CASES)(
  "paints the $id header tint, dividers, resize line and pin shadow in $mode mode",
  async ({ mode, config }) => {
    await render(
      <TenonConfigProvider config={config}>
        <span />
      </TenonConfigProvider>,
    );
    await mountCard();
    await expect.element(page.getByText("First record", { exact: true })).toBeVisible();
    const head = table().querySelector("thead th") ?? document.body;
    const tint = getComputedStyle(head).backgroundColor;
    // The header recipe's muted surface, else a quiet tint between the card and muted.
    expect(tint).toBe(
      resolveColor(
        config.components.table.header.surface === "muted"
          ? "var(--muted)"
          : "color-mix(in oklch, var(--muted) 55%, var(--card))",
      ),
    );
    expect(tint).not.toBe(background("tbody td"));
    // The cell-divider recipe draws header dividers too; other presets draw none.
    const divider = getComputedStyle(head);
    expect([
      divider.borderInlineEndWidth,
      divider.borderInlineEndStyle,
      divider.borderInlineEndColor,
    ]).toStrictEqual([
      config.components.table.cell.hasEndDivider ? "1px" : "0px",
      "solid",
      resolveColor("var(--border)"),
    ]);
    expect(resolveColor("var(--tn-table-pin-shadow-color)")).toBe(
      resolveColor(mode === "dark" ? "oklch(0 0 0 / 0.35)" : "oklch(0 0 0 / 0.1)"),
    );
    // The resize line shows while its header is hovered, at 3:1 against the tint and the hover.
    const line = () => getComputedStyle(resizeHandle("Record title").element(), "::before");
    expect(line().opacity).toBe("0");
    await userEvent.hover(page.getByRole("button", { name: /^Sort Record title/ }));
    await expect.poll(() => line().opacity).toBe("1");
    expect(contrast(line().backgroundColor, tint)).toBeGreaterThanOrEqual(3);
    expect(
      contrast(line().backgroundColor, getComputedStyle(head).backgroundColor),
    ).toBeGreaterThanOrEqual(3);
  },
);

it("shows the resize line only while its header is in use, widening to the ring line on its handle and through a drag", async () => {
  await mountCard();
  const handle = resizeHandle("Record title");
  await expect.element(handle).toBeVisible();
  const line = () => {
    const style = getComputedStyle(handle.element(), "::before");
    return [style.opacity, style.width, style.top, style.bottom, style.backgroundColor];
  };
  const quiet = resolveColor("var(--muted-foreground)");
  const ring = resolveColor("var(--ring)");
  expect(line()[0]).toBe("0");
  await userEvent.hover(handle);
  await expect.poll(line).toStrictEqual(["1", "2px", "0px", "0px", ring]);
  await dragHandle(handle, 32, {
    beforeRelease: async () => {
      // The pointer has left the handle; the gesture keeps the ring line.
      await expect.element(handle).toHaveAttribute("data-resizing");
      expect(line()).toStrictEqual(["1", "2px", "0px", "0px", ring]);
    },
  });
  await expect.element(handle).not.toHaveAttribute("data-resizing");
  // A press focuses the handle, and a focused header keeps its quiet line.
  handle.element().blur();
  await pointerOff();
  await expect.poll(() => line()[0]).toBe("0");
  // Touch has no hover, so the quiet line shows at rest.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(line).toStrictEqual(["1", "1px", "8px", "8px", quiet]);
});
