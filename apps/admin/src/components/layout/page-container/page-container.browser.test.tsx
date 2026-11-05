import type { CSSProperties } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PageContainer } from "./page-container.tsx";

const i18n = createI18n();

// The app frame's classes give the sticky layers the offsets the signed-in layout gives them, and
// make its main the page's scroll area.
function OrderPage({ sticky }: { sticky: boolean }) {
  return (
    <I18nextProvider i18n={i18n}>
      <div className="app-frame" data-scroll-mode="content">
        <main id={MAIN_CONTENT_ID} className="app-content-main" style={{ height: 480 }}>
          <PageContainer
            header={{ title: "Orders", sticky }}
            tabs={{
              label: "Order sections",
              value: "summary",
              onValueChange: () => undefined,
              items: [
                { value: "summary", label: "Summary" },
                { value: "history", label: "History" },
              ],
            }}
          >
            <p style={{ height: 2000 }}>Order lines</p>
          </PageContainer>
        </main>
      </div>
    </I18nextProvider>
  );
}

it("keeps a sticky header's title and section tabs in view while the page scrolls", async () => {
  // Wide and tall enough for a sticky header; narrow or short screens keep it in the page flow.
  await page.viewport(1280, 800);
  const screen = await render(<OrderPage sticky />);
  const main = page.getByRole("main");
  const title = page.getByRole("heading", { name: "Orders" });
  const tabs = page.getByRole("tablist", { name: "Order sections" });
  await userEvent.wheel(main, { delta: { y: 800 } });
  await expect.poll(() => main.element().scrollTop).toBeGreaterThan(400);
  await expect.element(title).toBeInViewport({ ratio: 1 });
  await expect.element(tabs).toBeInViewport({ ratio: 1 });
  // The tab row is the second layer, under the title row rather than over it.
  expect(tabs.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    title.element().getBoundingClientRect().bottom,
  );
  // Without sticky, the same scroll takes both out of view.
  await screen.rerender(<OrderPage sticky={false} />);
  expect(main.element().scrollTop).toBeGreaterThan(400);
  await expect.element(title).not.toBeInViewport();
  await expect.element(tabs).not.toBeInViewport();
});

// The app frame without a fixed app footer, which reserves no space under the page.
const FRAME_STYLE: CSSProperties & Record<`--${string}`, string> = {
  "--app-footer-reserve": "0px",
};

function FormPage({ bodyHeight, sticky = true }: { bodyHeight: number; sticky?: boolean }) {
  return (
    <I18nextProvider i18n={i18n}>
      <div className="app-frame" data-scroll-mode="content" style={FRAME_STYLE}>
        <div className="app-content-column">
          <main id={MAIN_CONTENT_ID} className="app-content-main" style={{ height: 480 }}>
            <div className="app-page-outlet">
              <PageContainer
                header={{ title: "Form demo" }}
                footer={{ actions: <button type="button">Save changes</button>, sticky }}
              >
                <p style={{ height: bodyHeight }}>Form fields</p>
              </PageContainer>
            </div>
          </main>
        </div>
      </div>
    </I18nextProvider>
  );
}

// The footer toolbar is the row that holds the page's actions.
function toolbarBox() {
  const toolbar = page.getByRole("button", { name: "Save changes" }).element().parentElement;
  if (!toolbar) {
    throw new Error("Expected the footer toolbar");
  }
  return toolbar.getBoundingClientRect();
}

it("follows a short body with the footer toolbar and keeps it at the bottom while a long page scrolls", async () => {
  await page.viewport(1280, 800);
  const screen = await render(<FormPage bodyHeight={80} />);
  const main = page.getByRole("main");
  const save = page.getByRole("button", { name: "Save changes" });
  // Right after a short body, rather than at the bottom of the page area.
  const short = toolbarBox();
  const gap = short.top - page.getByText("Form fields").element().getBoundingClientRect().bottom;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(short.height);
  expect(short.bottom).toBeLessThan(main.element().getBoundingClientRect().bottom - short.height);
  await screen.rerender(<FormPage bodyHeight={2000} />);
  await userEvent.wheel(main, { delta: { y: 800 } });
  await expect.poll(() => main.element().scrollTop).toBeGreaterThan(400);
  await expect.element(save).toBeInViewport({ ratio: 1 });
  expect(Math.round(toolbarBox().bottom)).toBe(
    Math.round(main.element().getBoundingClientRect().bottom),
  );
  // Without sticky, the same scroll leaves the toolbar at the end of the long body.
  await screen.rerender(<FormPage bodyHeight={2000} sticky={false} />);
  expect(main.element().scrollTop).toBeGreaterThan(400);
  await expect.element(save).not.toBeInViewport();
});
