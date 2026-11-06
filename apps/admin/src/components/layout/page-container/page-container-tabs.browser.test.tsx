import type { ComponentProps } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PageContainer } from "./page-container.tsx";

const i18n = createI18n();
const STAGES = {
  label: "Demo stages",
  items: [
    { value: "foundation", label: "Foundation" },
    { value: "basic", label: "Basic inputs" },
    { value: "select", label: "Select", disabled: true },
    { value: "number", label: "Number" },
  ],
};
beforeEach(async () => {
  await page.viewport(1440, 900);
});

// Real widths fire the component's own ResizeObservers, including translated label changes.
function Demo({
  width = 900,
  ...props
}: ComponentProps<typeof PageContainer> & { width?: number }) {
  return (
    <I18nextProvider i18n={i18n}>
      <div className="app-frame" data-scroll-mode="content" style={{ width }}>
        <main
          id={MAIN_CONTENT_ID}
          className="app-content-main"
          style={{ height: 480, overflowAnchor: "none", width: "100%", minWidth: 0 }}
        >
          <div style={{ height: 300 }} />
          <div style={{ width }}>
            <PageContainer {...props} />
          </div>
          <div style={{ height: 1000 }} />
        </main>
      </div>
    </I18nextProvider>
  );
}

it("links the section tabs to the body panel and leaves selection to the page", async () => {
  const onValueChange = vi.fn<(value: string) => void>();
  const screen = await render(
    <Demo header={{ title: "Form demo" }} tabs={{ ...STAGES, value: "basic", onValueChange }}>
      <p>Basic inputs body</p>
    </Demo>,
  );
  const list = page.getByRole("tablist", { name: "Demo stages" });
  expect(
    list
      .getByRole("tab")
      .elements()
      .map((tab) => tab.textContent),
  ).toStrictEqual(["Foundation", "Basic inputs", "Select", "Number"]);
  expect(
    list
      .getByRole("tab")
      .elements()
      .map((tab) => tab.getAttribute("aria-selected")),
  ).toStrictEqual(["false", "true", "false", "false"]);
  const basic = page.getByRole("tab", { name: "Basic inputs" });
  const panel = page.getByRole("tabpanel");
  expect(panel.elements()).toHaveLength(1);
  await expect.element(panel).toMatchTextContent("Basic inputs body");
  expect(panel.element().getAttribute("aria-labelledby")).toBe(basic.element().id);
  expect(basic.element().getAttribute("aria-controls")).toBe(panel.element().id);
  basic.element().focus();
  await userEvent.keyboard("{ArrowRight}");
  const disabled = page.getByRole("tab", { name: "Select" });
  await expect.element(disabled).toHaveFocus();
  await expect.element(disabled).toHaveAttribute("aria-disabled", "true");
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(page.getByRole("tab", { name: "Number" })).toHaveFocus();
  await userEvent.click(disabled, { force: true });
  expect(onValueChange).not.toHaveBeenCalled();
  await userEvent.click(page.getByRole("tab", { name: "Number" }));
  expect(onValueChange).toHaveBeenCalledWith("number", expect.anything());
  await expect.element(basic).toHaveAttribute("aria-selected", "true");
  await screen.rerender(
    <Demo header={{ title: "Form demo" }} tabs={{ ...STAGES, value: "number", onValueChange }}>
      <p>Number body</p>
    </Demo>,
  );
  await expect.element(panel).toMatchTextContent("Number body");
  expect(panel.element().getAttribute("aria-labelledby")).toBe(
    page.getByRole("tab", { name: "Number" }).element().id,
  );
});

it("reveals selected section tabs on mount, value and width changes without moving page focus or scroll", async () => {
  const items = [
    ...STAGES.items,
    { value: "extra", label: "More examples" },
    { value: "last", label: "Last examples" },
  ];
  const props = {
    header: { title: "Form demo" },
    tabs: { label: STAGES.label, items, value: "number", onValueChange: () => {} },
  };
  const screen = await render(<Demo {...props} width={280} />);
  const strip = page.getByRole("tablist").element().parentElement;
  if (!(strip instanceof HTMLElement)) {
    throw new Error("Expected the tab scrollport");
  }
  const selected = page.getByRole("tab", { name: "Number" });
  await expect.poll(() => strip.scrollLeft).toBeGreaterThan(0);
  const main = page.getByRole("main").element();
  main.scrollTop = 160;
  page.getByRole("heading", { name: "Form demo" }).element().focus({ preventScroll: true });
  const focus = document.activeElement;
  const mounted = strip.scrollLeft;
  await screen.rerender(<Demo {...props} width={240} />);
  await expect.poll(() => strip.scrollLeft).toBeGreaterThan(mounted);
  const resized = strip.scrollLeft;
  const wider = items.map((item) =>
    item.value === "number" ? { ...item, label: "Number inputs" } : item,
  );
  await screen.rerender(<Demo {...props} width={240} tabs={{ ...props.tabs, items: wider }} />);
  await expect.poll(() => strip.scrollLeft).toBeGreaterThan(resized);
  expect(selected.elements()).toHaveLength(0);
  await screen.rerender(
    <Demo {...props} width={240} tabs={{ ...props.tabs, value: "foundation" }} />,
  );
  await expect.poll(() => strip.scrollLeft).toBe(0);
  expect(main.scrollTop).toBe(160);
  expect(document.activeElement).toBe(focus);
});

it("reveals a selected section tab clear of the row's edge fades", async () => {
  const items = [
    ...STAGES.items,
    { value: "extra", label: "More examples" },
    { value: "last", label: "Last examples" },
  ];
  const props = {
    header: { title: "Form demo" },
    tabs: { label: STAGES.label, items, value: "number", onValueChange: () => {} },
  };
  const screen = await render(<Demo {...props} width={240} />);
  const strip = page.getByRole("tablist").element().parentElement;
  if (!(strip instanceof HTMLElement)) {
    throw new Error("Expected the tab scrollport");
  }
  await expect
    .poll(() =>
      Math.round(
        strip.getBoundingClientRect().right -
          page.getByRole("tab", { name: "Number" }).element().getBoundingClientRect().right,
      ),
    )
    .toBe(40);
  await screen.rerender(<Demo {...props} width={240} tabs={{ ...props.tabs, value: "basic" }} />);
  await expect
    .poll(() =>
      Math.round(
        page.getByRole("tab", { name: "Basic inputs" }).element().getBoundingClientRect().left -
          strip.getBoundingClientRect().left,
      ),
    )
    .toBe(40);
});

it("brings a section tab scrolled out of its row into view when it takes focus", async () => {
  // Keep the native scrolling effect while observing the component's nearest-scroll contract.
  const nativeScrollIntoView = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "scrollIntoView",
  )?.value;
  if (typeof nativeScrollIntoView !== "function") {
    throw new Error("Expected native scrolling");
  }
  const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (
    this: Element,
    options,
  ) {
    Reflect.apply(nativeScrollIntoView, this, [options]);
  });
  await render(
    <Demo
      width={240}
      header={{ title: "Form demo" }}
      tabs={{ ...STAGES, value: "foundation", onValueChange: () => {} }}
    />,
  );
  const strip = page.getByRole("tablist").element().parentElement;
  if (!(strip instanceof HTMLElement)) {
    throw new Error("Expected the tab scrollport");
  }
  // The selected-tab observer's initial delivery must finish before keyboard focus owns scrolling.
  await document.fonts.ready;
  await new Promise<void>((resolve) => {
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      resolve();
    });
    observer.observe(strip);
  });
  page.getByRole("tab", { name: "Foundation" }).element().focus();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
  const number = page.getByRole("tab", { name: "Number" });
  await expect.element(number).toHaveFocus();
  expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest", inline: "nearest" });
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(number.element());
  await expect.poll(() => strip.scrollLeft).toBeGreaterThan(0);
  const bounds = number.element().getBoundingClientRect();
  expect(bounds.left).toBeGreaterThanOrEqual(strip.getBoundingClientRect().left);
  expect(bounds.right).toBeLessThanOrEqual(strip.getBoundingClientRect().right);
});
