import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { Button } from "./button.tsx";
import { DropdownMenu, DropdownMenuTrigger } from "./dropdown-menu.tsx";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip.tsx";

// The real pointer carries over between tests and would hover what mounts beneath it.
beforeEach(async () => {
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
});

afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

async function hover(element: Element) {
  await userEvent.hover(element);
  await expect.poll(() => element.matches(":hover")).toBe(true);
}

// The background once the transition its current state started, if any, has finished; Button has
// `transition-all`. `getAnimations()` flushes style first, so a transition the hover needs is listed.
async function settledBackground(element: Element) {
  await Promise.all(element.getAnimations().map((animation) => animation.finished));
  return getComputedStyle(element).backgroundColor;
}

// Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
async function useCoarsePointer() {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
}

const CORNERS: Array<[number, number]> = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

// Whether the element takes a tap at each corner of a width × height rectangle centred on it.
function takesCorners(element: Element, width: number, height: number) {
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  return CORNERS.map(
    ([dx, dy]) =>
      element === document.elementFromPoint(x + (dx * width) / 2, y + (dy * height) / 2),
  );
}

it("keeps a coarse Button's drawn size and centres a 44px hit area on it", async () => {
  await useCoarsePointer();
  await render(
    <div className="flex items-start gap-20 p-20">
      <Button size="icon" aria-label="Small" />
      <Button className="size-11" aria-label="Touch sized" />
      <Button>Wide label</Button>
    </div>,
  );
  const small = page.getByRole("button", { name: "Small" }).element();
  expect(small.getBoundingClientRect().height).toBe(32);
  expect(small.getBoundingClientRect().width).toBe(32);
  // 1px inside and outside a centred 44px square; Chromium rounds half-pixel points.
  expect(takesCorners(small, 42, 42)).toStrictEqual([true, true, true, true]);
  expect(takesCorners(small, 46, 46)).toStrictEqual([false, false, false, false]);
  // A side of 44px or more is its own target.
  const sized = page.getByRole("button", { name: "Touch sized" }).element();
  expect(takesCorners(sized, 42, 42)).toStrictEqual([true, true, true, true]);
  expect(takesCorners(sized, 46, 46)).toStrictEqual([false, false, false, false]);
  const wide = page.getByRole("button", { name: "Wide label" }).element();
  const { width } = wide.getBoundingClientRect();
  expect(wide.getBoundingClientRect().height).toBe(32);
  // Above and below the box, the target spans the padding box, inside the 1px border.
  expect(takesCorners(wide, width - 4, 42)).toStrictEqual([true, true, true, true]);
  expect(takesCorners(wide, width + 2, 42)).toStrictEqual([false, false, false, false]);
});

it("fades a focusable disabled Button to 50% and drops its hover", async () => {
  await render(
    <div className="flex gap-4 p-4">
      <Button variant="ghost">Enabled</Button>
      <Button variant="ghost" disabled focusableWhenDisabled>
        Disabled
      </Button>
    </div>,
  );
  const enabled = page.getByRole("button", { name: "Enabled" }).element();
  const disabled = page.getByRole("button", { name: "Disabled" });
  await expect.element(disabled).toHaveStyle({ opacity: "0.5", cursor: "default" });
  const resting = getComputedStyle(disabled.element()).backgroundColor;
  // The same variant fills on hover while enabled.
  await hover(enabled);
  expect(await settledBackground(enabled)).not.toBe(resting);
  await hover(disabled.element());
  expect(await settledBackground(disabled.element())).toBe(resting);
});

it("shows a busy Button at 80% with the progress cursor and no hover", async () => {
  await render(
    <div className="flex gap-4 p-4">
      <Button variant="ghost" disabled focusableWhenDisabled aria-busy>
        Focusable busy
      </Button>
      <Button variant="ghost" disabled aria-busy>
        Native busy
      </Button>
      <Button variant="ghost" disabled>
        Native disabled
      </Button>
    </div>,
  );
  const focusableBusy = page.getByRole("button", { name: "Focusable busy" });
  const nativeBusy = page.getByRole("button", { name: "Native busy" });
  await expect.element(focusableBusy).toHaveStyle({ opacity: "0.8", cursor: "progress" });
  // A busy native disabled Button keeps pointer events, so its progress cursor shows.
  await expect
    .element(nativeBusy)
    .toHaveStyle({ opacity: "0.8", cursor: "progress", pointerEvents: "auto" });
  // Not busy, it stays inert, as generated.
  await expect
    .element(page.getByRole("button", { name: "Native disabled" }))
    .toHaveStyle({ opacity: "0.5", pointerEvents: "none" });
  for (const busy of [focusableBusy, nativeBusy]) {
    const resting = getComputedStyle(busy.element()).backgroundColor;
    await hover(busy.element());
    expect(await settledBackground(busy.element())).toBe(resting);
  }
});

it("opens a Tooltip on a focusable disabled Button", async () => {
  await render(
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button disabled focusableWhenDisabled>
              Send test email
            </Button>
          }
        />
        <TooltipContent>No email provider</TooltipContent>
      </Tooltip>
    </TooltipProvider>,
  );
  await userEvent.hover(page.getByRole("button", { name: "Send test email" }));
  await expect.element(page.getByText("No email provider")).toBeVisible();
});

it("keeps a caller's hover fill on an enabled Button", async () => {
  await render(
    <div className="flex gap-4 p-4">
      <Button variant="ghost" className="hover:bg-tn-error-surface">
        Remove
      </Button>
      <span data-testid="reference" className="size-4 bg-tn-error-surface" />
    </div>,
  );
  const button = page.getByRole("button", { name: "Remove" }).element();
  const expected = getComputedStyle(page.getByTestId("reference").element()).backgroundColor;
  await hover(button);
  expect(await settledBackground(button)).toBe(expected);
});

// A Menu trigger rendering a Button passes its `disabled` to it, so the Button drops its hover.
it("drops the hover of a busy disabled Menu trigger's Button", async () => {
  await render(
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled
        aria-busy
        aria-label="More"
        render={<Button type="button" variant="ghost" size="icon" />}
      />
    </DropdownMenu>,
  );
  const trigger = page.getByRole("button", { name: "More" });
  await expect.element(trigger).toHaveStyle({ opacity: "0.8", cursor: "progress" });
  const resting = getComputedStyle(trigger.element()).backgroundColor;
  await hover(trigger.element());
  expect(await settledBackground(trigger.element())).toBe(resting);
});
