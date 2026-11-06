import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PageContainer } from "./page-container.tsx";

const i18n = createI18n();
beforeEach(async () => {
  await page.viewport(1440, 900);
});
afterEach(() => {
  document.documentElement.removeAttribute("style");
});

// Supplies the actual app scroll area and its sizing variables.
function Frame({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <div className="app-frame" data-scroll-mode="content">
        <div className="app-content-column">
          <main id={MAIN_CONTENT_ID} className="app-content-main" style={{ height: 480 }}>
            <div className="app-page-outlet">{children}</div>
          </main>
        </div>
      </div>
    </I18nextProvider>
  );
}

// The app frame's classes give the sticky layers the offsets the signed-in layout gives them, and
// make its main the page's scroll area.
function OrderPage({ sticky }: { sticky: boolean }) {
  return (
    <I18nextProvider i18n={i18n}>
      <div className="app-frame" data-scroll-mode="content">
        <main id={MAIN_CONTENT_ID} className="app-content-main" style={{ height: 480 }}>
          <PageContainer
            header={{ title: "Orders", description: "Local examples.", sticky }}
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
  await expect.element(page.getByText("Local examples.")).not.toBeInViewport();
  const row = title.element().parentElement?.parentElement;
  await expect.poll(() => row?.hasAttribute("data-stuck")).toBe(true);
  const tabsLayer = tabs.element().parentElement?.parentElement;
  const published = Number.parseFloat(
    document.documentElement.style.getPropertyValue("--page-sticky-header-height"),
  );
  expect(published).toBe(
    (row?.getBoundingClientRect().height ?? 0) + (tabsLayer?.getBoundingClientRect().height ?? 0),
  );
  // The tab row is the second layer, under the title row rather than over it.
  expect(tabs.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    title.element().getBoundingClientRect().bottom,
  );
  // Without sticky, the same scroll takes both out of view.
  await screen.rerender(<OrderPage sticky={false} />);
  expect(main.element().scrollTop).toBeGreaterThan(400);
  await expect.element(title).not.toBeInViewport();
  await expect.element(tabs).not.toBeInViewport();
  expect(document.documentElement.style.getPropertyValue("--page-sticky-header-height")).toBe("");
});

it("keeps header tags in the pinned title row of a sticky header", async () => {
  await render(
    <Frame>
      <PageContainer
        header={{
          title: "Alex Morgan",
          tags: <span>Active</span>,
          description: "alex@example.test",
          sticky: true,
        }}
      >
        <p style={{ height: 2000 }}>Body</p>
      </PageContainer>
    </Frame>,
  );
  await userEvent.wheel(page.getByRole("main"), { delta: { y: 800 } });
  await expect.poll(() => page.getByRole("main").element().scrollTop).toBeGreaterThan(400);
  await expect
    .element(page.getByRole("heading", { name: "Alex Morgan" }))
    .toBeInViewport({ ratio: 1 });
  await expect.element(page.getByText("Active")).toBeInViewport({ ratio: 1 });
  await expect.element(page.getByText("alex@example.test")).not.toBeInViewport();
  expect(document.title).toBe("Alex Morgan · Tenon Admin");
});

it("lets the strip under a sticky title row without tabs take the pointer only while stuck", async () => {
  const screen = await render(
    <Frame>
      <PageContainer header={{ title: "Settings", description: "Local examples.", sticky: true }}>
        <p style={{ height: 2000 }}>Body</p>
      </PageContainer>
    </Frame>,
  );
  const row = page.getByRole("heading", { name: "Settings" }).element()
    .parentElement?.parentElement;
  // This decorative separator has no accessible role or name.
  const separator = row?.querySelector(".top-full");
  if (!(row instanceof HTMLElement) || !(separator instanceof HTMLElement)) {
    throw new Error("Expected sticky title and separator");
  }
  const height = row.getBoundingClientRect().height + separator.getBoundingClientRect().height;
  expect(document.documentElement.style.getPropertyValue("--page-sticky-header-height")).toBe(
    `${height}px`,
  );
  const bounds = separator.getBoundingClientRect();
  expect(document.elementFromPoint(bounds.left + 100, bounds.top + 6)).not.toBe(separator);
  await userEvent.wheel(page.getByRole("main"), { delta: { y: 800 } });
  await expect.poll(() => row.hasAttribute("data-stuck")).toBe(true);
  const pinned = separator.getBoundingClientRect();
  expect(document.elementFromPoint(pinned.left + 100, pinned.top + 6)).toBe(separator);
  await userEvent.wheel(page.getByRole("main"), { delta: { y: -2000 } });
  await expect.poll(() => row.hasAttribute("data-stuck")).toBe(false);
  await screen.unmount();
  expect(document.documentElement.style.getPropertyValue("--page-sticky-header-height")).toBe("");
});

it("marks the title row stuck from the scroll offset where it sticks below chrome above main", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <div className="app-frame" data-scroll-mode="content">
        {/* Stands in for the Header and page tabs above the page scroll area. */}
        <div style={{ height: 100 }} />
        <main id={MAIN_CONTENT_ID} className="app-content-main" style={{ height: 480 }}>
          <PageContainer
            header={{ title: "Settings", description: "Local examples.", sticky: true }}
          >
            <p style={{ height: 2000 }}>Body</p>
          </PageContainer>
        </main>
      </div>
    </I18nextProvider>,
  );
  const main = page.getByRole("main").element();
  const row = page.getByRole("heading", { name: "Settings" }).element()
    .parentElement?.parentElement;
  if (!(row instanceof HTMLElement)) {
    throw new Error("Expected sticky title row");
  }
  // The row sticks one sticky offset below main's top, not at the viewport's top.
  const offset = Number.parseFloat(getComputedStyle(row).top);
  expect(offset).toBeGreaterThan(0);
  const natural = row.getBoundingClientRect().top - main.getBoundingClientRect().top;
  const sticksAt = natural - offset;
  // Half an offset past the point where the row sticks: stuck, though its start has not yet left
  // main or the viewport.
  main.scrollTo({ top: sticksAt + offset / 2 });
  await expect.poll(() => row.hasAttribute("data-stuck")).toBe(true);
  expect(row.getBoundingClientRect().top).toBe(main.getBoundingClientRect().top + offset);
  // Just before that point the row still scrolls with the page.
  main.scrollTo({ top: sticksAt - 8 });
  await expect.poll(() => row.hasAttribute("data-stuck")).toBe(false);
});

it("keeps a sticky header static on narrow or short screens", async () => {
  const cases = [
    { width: 767, height: 900 },
    { width: 1440, height: 719 },
  ];
  expect(cases).toHaveLength(2);
  for (const size of cases) {
    await page.viewport(size.width, size.height);
    const screen = await render(
      <Frame>
        <PageContainer
          header={{ title: "Form demo", description: "Local examples.", sticky: true }}
        >
          <p style={{ height: 2000 }}>Body</p>
        </PageContainer>
      </Frame>,
    );
    expect(document.documentElement.style.getPropertyValue("--page-sticky-header-height")).toBe("");
    await userEvent.wheel(page.getByRole("main"), { delta: { y: 800 } });
    await expect.poll(() => page.getByRole("main").element().scrollTop).toBeGreaterThan(400);
    await expect.element(page.getByRole("heading", { name: "Form demo" })).not.toBeInViewport();
    await expect.element(page.getByText("Local examples.")).not.toBeInViewport();
    await screen.unmount();
  }
});
