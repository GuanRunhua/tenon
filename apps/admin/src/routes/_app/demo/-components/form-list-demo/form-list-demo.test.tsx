// @vitest-environment jsdom
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { FormListDemo } from "./form-list-demo.tsx";

const LINE_HEIGHT = 48;
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
// The window's scroll position and where the list starts in the page; the window scrolls since no
// ancestor in this fixture does.
let scrollTop = 0;
let listTop = 0;

// The Demo runs as the app frame provides Motion; reduced motion settles a drop at once.
async function mount(config: TenonFormConfig = {}) {
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <LazyMotion features={domMax} strict>
          <MotionConfig reducedMotion="user">
            <FormListDemo config={config} />
          </MotionConfig>
        </LazyMotion>
      </I18nextProvider>,
    ),
  );
}
async function settle(action: () => void) {
  await act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}
// Parse a state panel's JSON; a dash means nothing has been submitted yet.
function readPanel(selector: string): unknown {
  const text = document.querySelector(`${selector} [role="group"]`)?.textContent ?? "";
  return text === "" ? null : JSON.parse(text);
}
function modelIds() {
  const model = readPanel("[data-demo-model]");
  if (!isModel(model)) {
    throw new Error("model missing");
  }
  return model.items.map((item) => item.id ?? null);
}
function isModel(value: unknown): value is { items: { id?: number; name: string }[] } {
  return typeof value === "object" && value !== null && "items" in value;
}
function lines() {
  return [...document.querySelectorAll<HTMLElement>("[data-line-key]")];
}
// The rendered line order, by each line's name input.
function renderedNames() {
  return lines().map((line) => line.querySelector("input")?.value);
}
function button(name: string) {
  const element = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.getAttribute("aria-label") === name || candidate.textContent === name,
  );
  if (!element) {
    throw new Error(`Button ${name} missing`);
  }
  return element;
}
function input(name: string) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}
async function typeText(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    descriptor?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function press(target: HTMLElement) {
  await settle(() => {
    target.focus();
    target.click();
  });
}
async function pointer(type: string, target: EventTarget, pointerId: number, clientY: number) {
  await act(async () => {
    target.dispatchEvent(
      new PointerEvent(type, { pointerId, isPrimary: true, button: 0, clientY, bubbles: true }),
    );
  });
}
// A handle press that becomes a drag after 4px, then moves to clientY.
async function dragTo(row: number, clientY: number, pointerId = 1) {
  await pointer("pointerdown", button(`Drag row ${row}`), pointerId, row * LINE_HEIGHT - 24);
  await pointer("pointermove", window, pointerId, clientY);
}
async function drop(clientY: number, pointerId = 1) {
  await pointer("pointerup", window, pointerId, clientY);
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    addEventListener() {},
    removeEventListener() {},
  }));
  // Lines are stacked 48px slots in their own list; offsetTop ignores glide transforms.
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(LINE_HEIGHT);
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    const siblings = [...(this.parentElement?.children ?? [])].filter((element) =>
      element.hasAttribute("data-line-key"),
    );
    return Math.max(siblings.indexOf(this), 0) * LINE_HEIGHT;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const top = listTop - scrollTop + (this.hasAttribute("data-line-key") ? this.offsetTop : 0);
    return new DOMRect(0, top, 800, this.hasAttribute("data-line-key") ? LINE_HEIGHT : 400);
  });
  scrollTop = 0;
  listTop = 0;
  vi.spyOn(window, "scrollBy").mockImplementation((_x, y) => {
    if (typeof y === "number") {
      scrollTop = Math.max(0, scrollTop + y);
    }
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("Q15/Q19: the preview reorders keys only; one drop commits one move and keeps an edit made during the drag", async () => {
  await mount();
  const [paper, pen] = renderedNames();
  await dragTo(1, 125);
  expect(renderedNames()).toStrictEqual([pen, "", paper]);
  expect(document.querySelector("[data-drag-slot]")?.querySelector("input")?.value).toBe(paper);
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  await typeText(input("items[1].name"), "Blue gel pen");
  expect(renderedNames()).toStrictEqual(["Blue gel pen", "", paper]);
  await drop(125);
  expect(modelIds()).toStrictEqual([102, 103, 101]);
  expect(renderedNames()).toStrictEqual(["Blue gel pen", "", paper]);
  expect(document.querySelector("[data-drag-slot]")).toBeNull();
  expect(document.activeElement).toBe(button("Drag row 3"));
});

it("Q18: Escape restores the committed order and the pointer's late release does nothing", async () => {
  await mount();
  const before = renderedNames();
  await dragTo(1, 125);
  expect(button("Add line").disabled).toBe(true);
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  expect(renderedNames()).toStrictEqual(before);
  expect(document.activeElement).toBe(button("Drag row 1"));
  await drop(125);
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  expect(button("Add line").disabled).toBe(false);
});

it("Q18: pointercancel and window blur cancel, and a new session ignores the old pointer", async () => {
  await mount();
  await dragTo(1, 125, 1);
  await pointer("pointercancel", window, 1, 125);
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  await dragTo(3, 0, 2);
  await drop(0, 1);
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  await act(async () => window.dispatchEvent(new Event("blur")));
  await drop(0, 2);
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  await dragTo(3, 0, 3);
  await drop(0, 3);
  expect(modelIds()).toStrictEqual([103, 101, 102]);
});

it("Q18: losing pointer capture cancels, and the pointer's later release does nothing", async () => {
  await mount();
  const before = renderedNames();
  await dragTo(1, 125);
  const list = lines()[0]?.parentElement;
  if (!list) {
    throw new Error("list missing");
  }
  await pointer("lostpointercapture", list, 1, 125);
  expect(document.querySelector("[data-drag-slot]")).toBeNull();
  expect(renderedNames()).toStrictEqual(before);
  await drop(125);
  expect(modelIds()).toStrictEqual([101, 102, 103]);
});

it("Q19: an outside reset ends the preview, and the held pointer does nothing afterwards", async () => {
  await mount();
  await dragTo(1, 125);
  expect(document.querySelector("[data-drag-slot]")).not.toBeNull();
  await press(button("Load server data"));
  expect(document.querySelector("[data-drag-slot]")).toBeNull();
  expect(modelIds()).toStrictEqual([103, 102, 101, null]);
  await drop(125);
  expect(modelIds()).toStrictEqual([103, 102, 101, null]);
});

it("Q21: submitting during a drag ends the preview and submits the canonical order", async () => {
  await mount();
  await press(button("Load server data"));
  await dragTo(1, 125);
  await press(button("Submit example"));
  expect(document.querySelector("[data-drag-slot]")).toBeNull();
  const payload = readPanel("[data-demo-payload]");
  expect(isModel(payload) ? payload.items.map((item) => item.id ?? null) : payload).toStrictEqual([
    103,
    102,
    101,
    null,
  ]);
});

it("R11: a drag near the viewport edge scrolls 12px and swaps by where the scroll left the slots", async () => {
  await mount();
  // jsdom's window is 768px tall; the list starts near its bottom edge.
  listTop = 680;
  const [paper, pen] = renderedNames();
  await pointer("pointerdown", button("Drag row 1"), 1, listTop + 24);
  // Before the scroll the second slot's middle is at 752; the 12px scroll moves it to 740.
  await pointer("pointermove", window, 1, 745);
  expect(window.scrollBy).toHaveBeenLastCalledWith(0, 12);
  expect(renderedNames()).toStrictEqual([pen, paper, ""]);
  // At the top edge the window scrolls back, and the line returns above its neighbour.
  await pointer("pointermove", window, 1, 20);
  expect(window.scrollBy).toHaveBeenLastCalledWith(0, -12);
  expect(renderedNames()).toStrictEqual([paper, pen, ""]);
  await pointer("pointermove", window, 1, 745);
  expect(renderedNames()).toStrictEqual([pen, paper, ""]);
  await drop(745);
  expect(modelIds()).toStrictEqual([102, 101, 103]);
});

it("Q15: dropping a line at its own position writes nothing", async () => {
  await mount();
  const before = readPanel("[data-demo-model]");
  await dragTo(2, 80);
  await drop(80);
  expect(readPanel("[data-demo-model]")).toStrictEqual(before);
});

it("R10: Add focuses the new line's name; deleting the focused line moves to the next delete, the previous one, then Add", async () => {
  await mount();
  await press(button("Add line"));
  expect(document.activeElement).toBe(input("items[3].name"));
  expect(modelIds()).toStrictEqual([101, 102, 103, null]);
  await press(button("Delete row 1"));
  expect(modelIds()).toStrictEqual([102, 103, null]);
  expect(document.activeElement).toBe(button("Delete row 1"));
  await press(button("Delete row 3"));
  expect(document.activeElement).toBe(button("Delete row 2"));
  await press(button("Delete row 2"));
  await press(button("Delete row 1"));
  expect(modelIds()).toStrictEqual([]);
  expect(document.activeElement).toBe(button("Add line"));
  expect(document.body.textContent).toContain("No lines yet");
});

it("R10: moves keep focus on the same line's button, switching direction at a boundary", async () => {
  await mount();
  await press(button("Move row 1 down"));
  expect(modelIds()).toStrictEqual([102, 101, 103]);
  expect(document.activeElement).toBe(button("Move row 2 down"));
  await press(button("Move row 2 down"));
  expect(modelIds()).toStrictEqual([102, 103, 101]);
  expect(document.activeElement).toBe(button("Move row 3 up"));
  expect(button("Move row 3 down").disabled).toBe(true);
});

it("Q37: a line's error follows it when another line moves past it", async () => {
  await mount();
  const unnamed = input("items[2].name");
  await settle(() => {
    unnamed.focus();
    unnamed.blur();
  });
  const line = unnamed.closest<HTMLElement>("[data-line-key]");
  expect(line?.textContent).toContain("Enter an item name.");
  await press(button("Move row 3 up"));
  expect(modelIds()).toStrictEqual([101, 103, 102]);
  expect(line?.querySelector("input")?.getAttribute("name")).toBe("items[1].name");
  expect(line?.textContent).toContain("Enter an item name.");
});

it("R9/Q24: read-only hides the structural controls, disabled keeps them disabled", async () => {
  await mount({ readOnly: true });
  expect(document.querySelectorAll("[data-line-action]")).toHaveLength(0);
  expect(
    [...document.querySelectorAll("button")].some((item) => item.textContent === "Add line"),
  ).toBe(false);
  expect(lines()).toHaveLength(3);
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  await mount({ disabled: true });
  const actions = [...document.querySelectorAll<HTMLButtonElement>("[data-line-action]")];
  expect(actions).toHaveLength(12);
  expect(actions.every((action) => action.disabled)).toBe(true);
  expect(button("Add line").disabled).toBe(true);
});

it("R9: an empty list blocks submission with its array error below the lines", async () => {
  await mount();
  for (const _ of [1, 2, 3]) {
    await press(button("Delete row 1"));
  }
  await press(button("Submit example"));
  const field = document.querySelector('[data-form-name="items"]');
  expect(field?.querySelector('[data-slot="field-error"]')?.textContent).toBe(
    "Add at least one line.",
  );
  expect(readPanel("[data-demo-payload]")).toBeNull();
});
