// @vitest-environment jsdom
import { act } from "react";
import type { ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PageContainer } from "./page-container.tsx";

const STICKY_QUERY = "(min-width: 768px) and (min-height: 720px)";
const viewport = { width: 1440, height: 900 };
// Records each sentinel observer so a test can report the sentinel leaving the scroll area.
class IntersectionObserverStub implements IntersectionObserver {
  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly scrollMargin = "0px";
  readonly thresholds: readonly number[] = [0];
  readonly targets: Element[] = [];
  readonly #callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.#callback = callback;
    this.root = options?.root ?? null;
    this.rootMargin = options?.rootMargin ?? "0px";
    intersections.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
  notify(entry: IntersectionObserverEntry) {
    this.#callback([entry], this);
  }
}
let intersections: IntersectionObserverStub[] = [];
let root: ReturnType<typeof createRoot> | undefined;
let scroller: HTMLElement;

beforeEach(() => {
  viewport.width = 1440;
  viewport.height = 900;
  intersections = [];
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === STICKY_QUERY && viewport.width >= 768 && viewport.height >= 720,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
  // Heights of the measured page parts; jsdom lays nothing out.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    let height = 0;
    if (this.querySelector('[role="tablist"]') && !this.querySelector("h1")) {
      height = 33;
    } else if (this.querySelector("h1") && !this.querySelector('[role="tablist"]')) {
      height = 40;
    } else if (
      [...this.querySelectorAll("button")].some((button) => button.textContent === "Save changes")
    ) {
      height = 56;
    } else if (this.className.includes("top-full")) {
      height = 13;
    }
    return new DOMRect(0, 0, 800, height);
  });
  const getComputedStyle = window.getComputedStyle.bind(window);
  // The resolved sticky offset of the title row, which the stylesheet supplies in a browser.
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    const style = getComputedStyle(element, pseudo);
    if (!(element instanceof HTMLElement && element.className.includes("sticky top-"))) {
      return style;
    }
    return new Proxy(style, {
      get: (target, key) => {
        if (key === "top") {
          return "24px";
        }
        const value: unknown = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  });
  scroller = document.createElement("main");
  scroller.id = MAIN_CONTENT_ID;
  scroller.dataset.scrollRestorationId = MAIN_CONTENT_ID;
  document.body.append(scroller);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  document.documentElement.removeAttribute("style");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(props: ComponentProps<typeof PageContainer>) {
  root ??= createRoot(scroller);
  const i18n = createI18n();
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <PageContainer {...props} />
      </I18nextProvider>,
    ),
  );
}

function titleRow() {
  const row = document.querySelector("h1")?.parentElement?.parentElement;
  if (!row) {
    throw new Error("Expected the title row");
  }
  return row;
}

function rootVariable(name: string) {
  return document.documentElement.style.getPropertyValue(name);
}

async function stick(isStuck: boolean) {
  const observer = intersections.at(-1);
  if (!observer) {
    throw new Error("Expected a stuck sentinel observer");
  }
  const target = observer.targets[0];
  if (!target) {
    throw new Error("Expected an observed sentinel");
  }
  const bounds = new DOMRect(0, isStuck ? 0 : 40, 800, 0);
  await act(async () =>
    observer.notify({
      target,
      time: 0,
      isIntersecting: !isStuck,
      intersectionRatio: 0,
      boundingClientRect: bounds,
      intersectionRect: isStuck ? new DOMRect() : bounds,
      rootBounds: new DOMRect(0, 24, 800, 876),
    }),
  );
}

const STAGES = {
  label: "Demo stages",
  items: [
    { value: "foundation", label: "Foundation" },
    { value: "basic", label: "Basic inputs" },
    { value: "select", label: "Select", disabled: true },
    { value: "number", label: "Number" },
  ],
} as const;

it("renders the title, description and actions on the page, with the body below them", async () => {
  await render({
    header: {
      title: "Users",
      description: "Manage the accounts that can sign in.",
      actions: <button type="button">New user</button>,
    },
    children: <section aria-label="User list" />,
  });
  const heading = document.querySelector("h1");
  expect(heading?.textContent).toBe("Users");
  expect(heading?.classList.contains("page-heading")).toBe(true);
  expect(document.title).toBe("Users · Tenon Admin");
  // Today's title row: the description sits beside the actions, under the title.
  expect(titleRow().textContent).toContain("Manage the accounts that can sign in.");
  expect(titleRow().querySelector("button")?.textContent).toBe("New user");
  const body = document.querySelector('[aria-label="User list"]')?.parentElement;
  expect(body?.className).toContain("mt-6");
  expect(body?.previousElementSibling?.contains(heading ?? null)).toBe(true);
  expect(document.querySelector('[role="tablist"]')).toBeNull();
  expect(rootVariable("--page-sticky-header-height")).toBe("");
});

it("puts header tags after the plain title on its line, and names the document with the title alone", async () => {
  await render({
    header: {
      title: "Alex Morgan",
      tags: <span data-slot="badge">Active</span>,
      description: "alex@example.test",
      actions: <button type="button">Edit</button>,
    },
  });
  const heading = document.querySelector("h1");
  expect(heading?.textContent).toBe("Alex Morgan");
  expect(document.title).toBe("Alex Morgan · Tenon Admin");
  const tag = heading?.nextElementSibling;
  expect(tag?.textContent).toBe("Active");
  const line = tag?.parentElement;
  expect(line?.className.split(" ")).toStrictEqual(
    expect.arrayContaining(["flex", "flex-wrap", "items-center"]),
  );
  // The description stays under the title line, and the actions beside the title column.
  expect(line?.nextElementSibling?.textContent).toBe("alex@example.test");
  expect(line?.parentElement?.nextElementSibling?.querySelector("button")?.textContent).toBe(
    "Edit",
  );
});

it("keeps header tags in the pinned title row of a sticky header", async () => {
  await render({
    header: {
      title: "Alex Morgan",
      tags: <span data-slot="badge">Active</span>,
      description: "alex@example.test",
      sticky: true,
    },
  });
  const heading = document.querySelector("h1");
  const row = heading?.closest('[class*="sticky top-"]');
  expect(row?.querySelector('[data-slot="badge"]')?.textContent).toBe("Active");
  // The description still scrolls under the pinned row.
  expect(row?.textContent).not.toContain("alex@example.test");
  expect(row?.nextElementSibling?.textContent).toBe("alex@example.test");
  expect(document.title).toBe("Alex Morgan · Tenon Admin");
});

it("pads the page with its gutters and lets a filling body grow into the page area", async () => {
  await render({ header: { title: "Account" }, children: <section aria-label="Card" /> });
  const container = scroller.firstElementChild;
  expect(container?.className).toContain(
    "px-(--page-gutter) pt-(--page-gutter) pb-(--page-bottom-gap)",
  );
  expect(container?.hasAttribute("data-page-fill")).toBe(false);
  const body = document.querySelector('[aria-label="Card"]')?.parentElement;
  expect(body?.className).not.toContain("grow");
  await render({
    header: { title: "Account" },
    content: { fill: true },
    children: <section aria-label="Card" className="min-h-0 grow basis-0" />,
  });
  // The stylesheet sizes a marked container to the visible page area; its body is a column the
  // card grows into, so nothing is measured.
  expect(scroller.firstElementChild).toBe(container);
  expect(container?.hasAttribute("data-page-fill")).toBe(true);
  expect(container?.className.split(" ")).toStrictEqual(
    expect.arrayContaining(["flex", "flex-col"]),
  );
  expect(body?.className.split(" ")).toStrictEqual(
    expect.arrayContaining(["mt-6", "flex", "grow", "flex-col"]),
  );
  await render({
    header: { title: "Form demo" },
    tabs: { ...STAGES, value: "basic", onValueChange: () => {} },
    content: { fill: true },
    children: <p>Basic inputs body</p>,
  });
  const tabsRoot = scroller.firstElementChild;
  expect(tabsRoot?.hasAttribute("data-page-fill")).toBe(true);
  expect(tabsRoot?.className).toContain("pb-(--page-bottom-gap)");
  expect(document.querySelector('[role="tabpanel"]')?.className.split(" ")).toStrictEqual(
    expect.arrayContaining(["flex", "grow", "flex-col"]),
  );
});

it("keeps the header in the page flow unless it opts into sticking", async () => {
  await render({ header: { title: "Form demo", description: "Local examples." } });
  expect(titleRow().className).not.toContain("sticky");
  expect(titleRow().parentElement?.className).not.toContain("contents");
  expect(intersections).toHaveLength(0);
});

it("pins the title row and the section tabs as two layers, with the description scrolling under them", async () => {
  const onValueChange = vi.fn<(value: string) => void>();
  await render({
    header: { title: "Form demo", description: "Local examples.", sticky: true },
    tabs: { ...STAGES, value: "basic", onValueChange },
  });
  const row = titleRow();
  const header = row.parentElement;
  expect(header?.className).toBe("contents");
  expect(row.className).toContain(
    "sticky top-[calc(var(--page-sticky-top)+var(--page-sticky-gap))]",
  );
  expect(row.className).toContain("bg-(--page-surface)");
  // The description leaves the pinned row, so it scrolls beneath it.
  expect(row.textContent).not.toContain("Local examples.");
  const description = row.nextElementSibling;
  expect(description?.textContent).toBe("Local examples.");
  const tabs = description?.nextElementSibling;
  expect(tabs?.querySelector('[role="tablist"]')).not.toBeNull();
  expect(tabs?.className).toContain(
    "sticky top-[calc(var(--page-sticky-top)+var(--page-sticky-gap)+var(--page-title-row-height))]",
  );
  expect(header?.style.getPropertyValue("--page-title-row-height")).toBe("40px");
  expect(rootVariable("--page-sticky-header-height")).toBe("73px");
  // The sentinel before the title row is watched against the actual page scroll element, below
  // the row's sticky offset.
  expect(row.previousElementSibling?.childElementCount).toBe(0);
  expect(intersections).toHaveLength(1);
  expect(intersections[0]?.root).toBe(scroller);
  expect(intersections[0]?.rootMargin).toBe("-24px 0px 0px 0px");
  expect(intersections[0]?.targets).toStrictEqual([row.previousElementSibling]);
  await stick(true);
  expect(row.hasAttribute("data-stuck")).toBe(true);
  expect(row.className).toContain("data-stuck:before:h-(--page-sticky-gap)");
  await stick(false);
  expect(row.hasAttribute("data-stuck")).toBe(false);
  await act(async () => root?.unmount());
  root = undefined;
  expect(rootVariable("--page-sticky-header-height")).toBe("");
});

it("shows a rule under the stuck title row when there are no section tabs", async () => {
  await render({ header: { title: "Settings", description: "Local examples.", sticky: true } });
  const separator = titleRow().querySelector(".top-full");
  expect(separator?.className).toContain("border-transparent");
  // Until it sticks, the strip lies over the description and must not take its pointer.
  expect(separator?.className).toContain("pointer-events-none");
  expect(rootVariable("--page-sticky-header-height")).toBe("53px");
  await stick(true);
  expect(separator?.className).toContain("border-border");
  expect(separator?.className).toContain("bg-(--page-surface)");
  // While stuck it covers content, which must not be clickable through it.
  expect(separator?.className).not.toContain("pointer-events-none");
});

it("keeps a sticky header static on narrow or short screens", async () => {
  const cases = [
    { width: 767, height: 900 },
    { width: 1440, height: 719 },
  ];
  expect(cases).toHaveLength(2);
  for (const size of cases) {
    Object.assign(viewport, size);
    await render({ header: { title: "Form demo", description: "Local examples.", sticky: true } });
    expect(titleRow().className).not.toContain("sticky");
    expect(titleRow().textContent).toContain("Local examples.");
    expect(rootVariable("--page-sticky-header-height")).toBe("");
    expect(intersections).toHaveLength(0);
    await act(async () => root?.unmount());
    root = undefined;
  }
});

it("links the section tabs to the body panel and leaves selection to the page", async () => {
  const onValueChange = vi.fn<(value: string) => void>();
  await render({
    header: { title: "Form demo" },
    tabs: { ...STAGES, value: "basic", onValueChange },
    children: <p>Basic inputs body</p>,
  });
  const list = document.querySelector('[role="tablist"]');
  expect(list?.getAttribute("aria-label")).toBe("Demo stages");
  const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
  expect(tabs.map((tab) => tab.textContent)).toStrictEqual([
    "Foundation",
    "Basic inputs",
    "Select",
    "Number",
  ]);
  expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toStrictEqual([
    "false",
    "true",
    "false",
    "false",
  ]);
  const panels = document.querySelectorAll('[role="tabpanel"]');
  expect(panels).toHaveLength(1);
  expect(panels[0]?.textContent).toContain("Basic inputs body");
  expect(panels[0]?.getAttribute("aria-labelledby")).toBe(tabs[1]?.id);
  expect(tabs[1]?.getAttribute("aria-controls")).toBe(panels[0]?.id);
  // Arrow keys move focus without selecting. Base UI keeps a disabled tab focusable, but it
  // cannot be selected.
  await act(async () => tabs[1]?.focus());
  for (const [from, to] of [
    [1, 2],
    [2, 3],
  ] as const) {
    await act(async () => {
      tabs[from]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(document.activeElement).toBe(tabs[to]);
  }
  expect(tabs[2]?.getAttribute("aria-disabled")).toBe("true");
  await act(async () => tabs[2]?.click());
  expect(onValueChange).not.toHaveBeenCalled();
  await act(async () => tabs[3]?.click());
  expect(onValueChange).toHaveBeenCalledWith("number", expect.anything());
  // The page owns the value: until it changes, the selection stays.
  expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
  await render({
    header: { title: "Form demo" },
    tabs: { ...STAGES, value: "number", onValueChange },
    children: <p>Number body</p>,
  });
  const panel = document.querySelector('[role="tabpanel"]');
  expect(panel?.textContent).toContain("Number body");
  expect(panel?.getAttribute("aria-labelledby")).toBe(tabs[3]?.id);
});

it("reveals selected section tabs on mount, value and width changes without moving page focus or scroll", async () => {
  const observations: {
    targets: Element[];
    notify: () => void;
    disconnect: ReturnType<typeof vi.fn>;
  }[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      readonly targets: Element[] = [];
      readonly disconnect = vi.fn<() => void>();
      constructor(callback: () => void) {
        observations.push({ targets: this.targets, notify: callback, disconnect: this.disconnect });
      }
      observe(target: Element) {
        this.targets.push(target);
      }
    },
  );
  let stripWidth = 240;
  let selectedWidth = 90;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.className.includes("overflow-x-auto") ? stripWidth : 0;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.getAttribute("role") === "tab") {
      const index = [...document.querySelectorAll('[role="tab"]')].indexOf(this);
      const scrollLeft = this.closest('[role="tablist"]')?.parentElement?.scrollLeft ?? 0;
      return new DOMRect(10 + index * 100 - scrollLeft, 0, index === 3 ? selectedWidth : 90, 33);
    }
    return new DOMRect(10, 0, stripWidth, 33);
  });
  scroller.scrollTop = 160;
  const props = {
    header: { title: "Form demo" },
    tabs: { ...STAGES, value: "number", onValueChange: () => {} },
    children: <p>Number body</p>,
  };
  await render(props);
  const strip = document.querySelector('[role="tablist"]')?.parentElement;
  expect(strip?.scrollLeft).toBe(150);
  const observation = observations.find((item) => strip && item.targets.includes(strip));
  expect(observation).toBeDefined();
  stripWidth = 200;
  await act(async () => observation?.notify());
  expect(strip?.scrollLeft).toBe(190);
  // Font/translated-label width can change without a controlled value update.
  selectedWidth = 140;
  await act(async () => observation?.notify());
  expect(strip?.scrollLeft).toBe(240);
  await render({ ...props, tabs: { ...props.tabs, value: "foundation" } });
  expect(strip?.scrollLeft).toBe(0);
  expect(observation?.disconnect).toHaveBeenCalled();
  expect(scroller.scrollTop).toBe(160);
  expect(document.activeElement).toBe(document.body);
});

it("fades the section tab row without a scrollbar and reveals tabs clear of the fades", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.className.includes("overflow-x-auto") ? 240 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.getAttribute("role") === "tab") {
      const index = [...document.querySelectorAll('[role="tab"]')].indexOf(this);
      const scrollLeft = this.closest('[role="tablist"]')?.parentElement?.scrollLeft ?? 0;
      return new DOMRect(10 + index * 100 - scrollLeft, 0, 90, 33);
    }
    return new DOMRect(10, 0, 240, 33);
  });
  // The stylesheet supplies the row's scroll padding, as wide as its edge fades, in a browser.
  const getStyle = vi.mocked(window.getComputedStyle).getMockImplementation();
  if (!getStyle) {
    throw new Error("Expected the computed style stub");
  }
  vi.mocked(window.getComputedStyle).mockImplementation((element, pseudo) => {
    const style = getStyle(element, pseudo);
    if (!(element instanceof HTMLElement && element.className.includes("overflow-x-auto"))) {
      return style;
    }
    return new Proxy(style, {
      get: (target, key) => {
        if (key === "scrollPaddingLeft" || key === "scrollPaddingRight") {
          return "40px";
        }
        const value: unknown = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  });
  const props = {
    header: { title: "Form demo" },
    tabs: { ...STAGES, value: "number", onValueChange: () => {} },
  };
  await render(props);
  const strip = document.querySelector('[role="tablist"]')?.parentElement;
  expect(strip?.className).toContain("scrollbar-none");
  expect(strip?.className).toContain("scroll-fade-x");
  expect(strip?.className).toContain("scroll-px-10");
  // The rule sits outside the masked row, so the fade never thins it.
  expect(strip?.className).not.toContain("border-b");
  expect(strip?.parentElement?.className).toContain("border-b");
  // The last tab ends 40px inside the strip's right edge rather than on it.
  expect(strip?.scrollLeft).toBe(190);
  // A tab hidden to the left stops 40px inside the strip's left edge.
  await render({ ...props, tabs: { ...props.tabs, value: "basic" } });
  expect(strip?.scrollLeft).toBe(60);
});

it("brings a section tab scrolled out of its row into view when it takes focus", async () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  const scrollIntoView = vi.fn<HTMLElement["scrollIntoView"]>();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
  try {
    await render({
      header: { title: "Form demo" },
      tabs: { ...STAGES, value: "basic", onValueChange: vi.fn<(value: string) => void>() },
    });
    const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
    await act(async () => tabs[3]?.focus());
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest", inline: "nearest" });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(tabs[3]);
  } finally {
    if (original) {
      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", original);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  }
});

it("replaces the body with a busy skeleton card while the title and tabs stay", async () => {
  const props = {
    header: { title: "Form demo" },
    tabs: { ...STAGES, value: "basic", onValueChange: () => {} },
    footer: { actions: <button type="button">Save changes</button> },
    children: <p>Loaded body</p>,
  };
  await render({ ...props, content: { loading: false } });
  const status = document.querySelector("output");
  expect(status?.textContent).toBe("");
  await render({ ...props, content: { loading: true } });
  expect(document.querySelector("h1")?.textContent).toBe("Form demo");
  expect(document.querySelectorAll('[role="tab"]')).toHaveLength(4);
  expect(document.body.textContent).not.toContain("Loaded body");
  const card = document.querySelector('[aria-busy="true"]');
  expect(card?.className).toContain("bg-card");
  expect(card?.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(8);
  // The same status element announces the change.
  expect(document.querySelector("output")).toBe(status);
  expect(status?.textContent).toBe("Loading…");
  expect(status?.className).toContain("sr-only");
  const footer = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Save changes",
  )?.parentElement;
  expect(footer?.hasAttribute("inert")).toBe(true);
  await render({ ...props, content: { loading: false } });
  expect(document.body.textContent).toContain("Loaded body");
  expect(status?.textContent).toBe("");
  expect(footer?.hasAttribute("inert")).toBe(false);
});

it("follows a short body with a sticky footer toolbar and publishes its clearance", async () => {
  const actions = (
    <>
      <button type="button">Reset</button>
      <button type="button">Save changes</button>
    </>
  );
  await render({
    header: { title: "Form demo" },
    footer: { actions },
    children: <p>Two fields</p>,
  });
  const bar = [...document.querySelectorAll("button")].at(-1)?.parentElement;
  expect(bar?.className).toContain("sticky bottom-(--app-footer-reserve)");
  // It bleeds through the page's side gutters and bottom gap to the edges of the page area.
  expect(bar?.className).toContain("-mx-(--page-gutter) -mb-(--page-bottom-gap)");
  expect(bar?.className).toContain("justify-end");
  expect(bar?.className).toContain("border-t");
  // No fill pushes the bar down; it comes right after the body.
  const body = document.querySelector("p")?.parentElement;
  expect(body?.nextElementSibling).toBe(bar);
  expect(body?.className).not.toContain("flex-1");
  expect(rootVariable("--page-footer-toolbar-height")).toBe("56px");
  await render({
    header: { title: "Form demo" },
    footer: { actions, sticky: false },
    children: <p>Two fields</p>,
  });
  expect(bar?.className).not.toContain("sticky");
  expect(bar?.className).toContain("border-t");
  expect(rootVariable("--page-footer-toolbar-height")).toBe("");
  await render({
    header: { title: "Form demo" },
    footer: { actions },
    children: <p>Two fields</p>,
  });
  expect(rootVariable("--page-footer-toolbar-height")).toBe("56px");
  await act(async () => root?.unmount());
  root = undefined;
  expect(rootVariable("--page-footer-toolbar-height")).toBe("");
});
