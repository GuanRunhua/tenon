import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";

import { card, cleanupCard, mountCard, setUpCard, table } from "#test/tenon-table.tsx";

beforeEach(async () => {
  await setUpCard();
  // Header cells take the muted fill on hover, so the pointer stays off the page.
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
});
afterEach(() => {
  cleanupCard();
  delete document.documentElement.dataset.tableHeaderSurface;
});

// A token's colour inside the card, serialized as a cell's computed background is.
function resolveColor(token: string) {
  const probe = document.createElement("div");
  probe.style.backgroundColor = `var(${token})`;
  card.element().append(probe);
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
}
function background(selector: string) {
  return getComputedStyle(table().querySelector(selector) ?? document.body).backgroundColor;
}

it("paints header cells with the muted surface that the header recipe selects", async () => {
  await mountCard();
  await expect.element(page.getByText("First record", { exact: true })).toBeVisible();
  const cardColor = resolveColor("--card");
  const mutedColor = resolveColor("--muted");
  expect(mutedColor).not.toBe(cardColor);
  expect(background("thead th")).toBe(cardColor);

  document.documentElement.dataset.tableHeaderSurface = "muted";
  expect(background("thead th")).toBe(mutedColor);
  expect(background("tbody td")).toBe(cardColor);
});
