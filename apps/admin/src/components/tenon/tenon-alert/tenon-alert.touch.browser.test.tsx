import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  measureActionLayout,
  mount,
  restoreRootAttributes,
  saveRootAttributes,
} from "#test/tenon-alert.tsx";

import { TenonAlert } from "./tenon-alert.tsx";

beforeEach(saveRootAttributes);
afterEach(async () => {
  restoreRootAttributes();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

it("centres the coarse Close and its 44px target on the title's first line at every root size", async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const rootSizes = [14, 16, 20];
  expect(rootSizes).toHaveLength(3);
  for (const rootFontSizePx of rootSizes) {
    const screen = await mount(
      // The padding keeps the target, which overhangs the notice, inside the viewport.
      <TenonConfigProvider config={{ tokens: { typography: { rootFontSizePx } } }}>
        <div className="p-8">
          <TenonAlert title="Coarse close" description="Details" onClose={() => {}} />
        </div>
      </TenonConfigProvider>,
    );
    const title = screen.getByText("Coarse close", { exact: true }).element();
    const line =
      title.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(title).lineHeight) / 2;
    const button = screen.getByRole("button", { name: "Close", exact: true }).element();
    const close = button.getBoundingClientRect();
    // The icon-xs Button keeps its drawn size, which scales with the root.
    expect(close.height).toBe(rootFontSizePx * 1.5);
    const centre = close.left + close.width / 2;
    expect(Math.abs(close.top + close.height / 2 - line)).toBeLessThanOrEqual(1);
    expect(document.elementFromPoint(centre, line - 20)).toBe(button);
    expect(document.elementFromPoint(centre, line + 20)).toBe(button);
    await screen.unmount();
  }
});

it("reserves a separate close column on coarse pointers and wraps long content and caller-sized actions", async () => {
  await page.viewport(320, 800);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const screen = await mount(
    <TenonConfigProvider config={{ tokens: { typography: { rootFontSizePx: 14 } } }}>
      <div style={{ width: 280 }}>
        <TenonAlert
          title="A long title for a narrow notice"
          description="example-reference-0123456789abcdefghijklmnopqrstuvwxyz0123456789"
          onClose={() => {}}
          actions={
            <Button type="button" className="h-auto max-w-full whitespace-normal">
              A longer action label that the owner allows to wrap across several lines
            </Button>
          }
        />
      </div>
    </TenonConfigProvider>,
  );
  const close = screen
    .getByRole("button", { name: "Close", exact: true })
    .element()
    .getBoundingClientRect();
  const title = screen
    .getByText("A long title for a narrow notice")
    .element()
    .getBoundingClientRect();
  const action = screen
    .getByRole("button", { name: /A longer action/ })
    .element()
    .getBoundingClientRect();
  // The icon-xs Close keeps its drawn size at the 14px root.
  expect([close.width, close.height]).toStrictEqual([21, 21]);
  expect(title.right).toBeLessThanOrEqual(close.left);
  expect(action.top).toBeGreaterThan(title.bottom);
  // The drawn content wraps inside the notice; only the invisible Close target may overhang it.
  const alert = screen.container.querySelector<HTMLElement>('[data-slot="alert"]');
  const description = alert?.querySelector<HTMLElement>('[data-slot="alert-description"]');
  expect(description?.scrollWidth).toBeLessThanOrEqual(description?.clientWidth ?? 0);
  expect(action.right).toBeLessThanOrEqual(alert?.getBoundingClientRect().right ?? 0);
  expect(close.right).toBeLessThanOrEqual(alert?.getBoundingClientRect().right ?? 0);
});

it("keeps a coarse title-row action at 28px with a 44px target on the first line and wraps a long label inside 40%", async () => {
  await page.viewport(1024, 800);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const screen = await mount(
    <div className="grid gap-4" style={{ width: 640 }}>
      <TenonAlert
        title="Devices could not be refreshed."
        description="Error 10003"
        onClose={() => {}}
        actions={
          <Button type="button" variant="outline" size="sm">
            Try again
          </Button>
        }
      />
      <TenonAlert
        title="This sample notice can be closed"
        description="Details"
        onClose={() => {}}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-auto min-h-7 max-w-full whitespace-normal"
          >
            View the longer example explanation and keep this notice open
          </Button>
        }
      />
    </div>,
  );
  const [short, long] = Array.from(
    screen.container.querySelectorAll<HTMLElement>('[data-slot="alert"]'),
  );
  if (!short || !long) {
    throw new Error("Both alerts must render");
  }
  const { alert, action, firstLine } = measureActionLayout(short);
  expect(action.height).toBe(28);
  expect(Math.abs(action.top + action.height / 2 - firstLine)).toBeLessThanOrEqual(1);
  expect(Math.abs(action.top - alert.top - 9)).toBeLessThanOrEqual(1);
  const tryAgain = screen.getByRole("button", { name: "Try again" }).element();
  const centre = action.left + action.width / 2;
  expect(document.elementFromPoint(centre, firstLine - 20)).toBe(tryAgain);
  expect(document.elementFromPoint(centre, firstLine + 20)).toBe(tryAgain);

  const wrapped = measureActionLayout(long);
  // The column holding the text and the action group.
  const content = long
    .querySelector('[data-slot="alert-title"]')
    ?.parentElement?.parentElement?.getBoundingClientRect();
  expect(wrapped.action.left).toBeGreaterThanOrEqual(wrapped.title.right);
  expect(wrapped.action.width).toBeLessThanOrEqual((content?.width ?? 0) * 0.4 + 1);
  expect(wrapped.action.height).toBeGreaterThan(28);
});
