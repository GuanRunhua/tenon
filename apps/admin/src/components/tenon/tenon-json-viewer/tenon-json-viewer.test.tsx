// @vitest-environment jsdom
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonJsonViewer } from "./tenon-json-viewer.tsx";

let root: Root | undefined;
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  Reflect.deleteProperty(navigator, "clipboard");
  vi.unstubAllGlobals();
});

async function mount(element: ReactNode, language = "en") {
  const i18n = createI18n();
  if (language !== "en") {
    await i18n.loadLanguages(language);
    await i18n.changeLanguage(language);
  }
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
  return container;
}

// Each fold toggle as its name and whether it is open.
function readToggles(container: HTMLElement) {
  return [...container.querySelectorAll("button[aria-expanded]")].map((button) => [
    button.getAttribute("aria-label"),
    button.getAttribute("aria-expanded"),
  ]);
}

const FORM_STATE = {
  values: { name: "Ada", roles: ["editor"], preferences: { locale: "en" } },
  isSubmitting: false,
  serverFeedback: null,
};

it("renders a short scalar or an empty container inline and a null as the empty value", async () => {
  const cases: [unknown, string][] = [
    ["Ada", '"Ada"'],
    [42, "42"],
    [true, "true"],
    [{}, "{}"],
    [[], "[]"],
    ["x".repeat(46), `"${"x".repeat(46)}"`],
  ];
  expect(cases).toHaveLength(6);
  for (const [value, text] of cases) {
    const container = await mount(<TenonJsonViewer value={value} />);
    expect(container.querySelector("code")?.textContent).toBe(text);
    expect(container.querySelector('[role="group"]')).toBeNull();
    await act(async () => root?.unmount());
    document.body.replaceChildren();
  }
  const empty = await mount(<TenonJsonViewer value={null} />);
  expect(empty.textContent).toBe("—Empty");
  // 49 characters with the quotes: past the inline limit.
  const long = await mount(<TenonJsonViewer value={"x".repeat(47)} label="Note" />);
  expect(long.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Note");
  expect(long.querySelector("code")).toBeNull();
});

it("opens containers to the default depth and folds, expands and collapses all", async () => {
  const container = await mount(<TenonJsonViewer value={FORM_STATE} defaultExpandDepth={1} />);
  expect(container.textContent).toContain("Object · 3 keys");
  expect(readToggles(container)).toStrictEqual([
    ["root", "true"],
    ["values", "false"],
  ]);
  // A folded container shows its size after the closing bracket.
  expect(container.textContent).toContain('"values": {…},3 keys');

  const values = container.querySelector<HTMLButtonElement>('button[aria-label="values"]');
  await act(async () => values?.click());
  expect(readToggles(container)).toStrictEqual([
    ["root", "true"],
    ["values", "true"],
    ["roles", "false"],
    ["preferences", "false"],
  ]);

  const all = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Expand all",
  );
  await act(async () => all?.click());
  expect(readToggles(container).every(([, expanded]) => expanded === "true")).toBe(true);
  expect(container.textContent).toContain('"locale": "en"');
  const collapse = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Collapse all",
  );
  await act(async () => collapse?.click());
  expect(readToggles(container)).toStrictEqual([["root", "false"]]);
});

it("keeps the reader's folds when the value updates and names the root in the active language", async () => {
  const container = await mount(<TenonJsonViewer value={FORM_STATE} />, "zh-CN");
  expect(readToggles(container)[0]).toStrictEqual(["根节点", "true"]);
  const roles = container.querySelector<HTMLButtonElement>('button[aria-label="roles"]');
  await act(async () => roles?.click());
  expect(roles?.getAttribute("aria-expanded")).toBe("true");
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <TenonJsonViewer value={{ ...FORM_STATE, isSubmitting: true }} />
      </I18nextProvider>,
    ),
  );
  expect(container.querySelector('button[aria-label="roles"]')?.getAttribute("aria-expanded")).toBe(
    "true",
  );
});

it("shows values as JSON writes them and copies the indented JSON", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const value = { at: new Date("2026-10-21T10:40:00Z"), skipped: undefined, count: 2 };
  const container = await mount(
    <TenonJsonViewer value={value} label="Payload" maxHeight="12rem" />,
  );
  expect(container.textContent).toContain('"at": "2026-10-21T10:40:00.000Z"');
  expect(container.textContent).not.toContain("skipped");
  const scroller = container.querySelector<HTMLElement>('[role="group"]');
  expect(scroller?.tabIndex).toBe(0);
  expect(scroller?.style.maxHeight).toBe("12rem");
  const copy = container.querySelector<HTMLButtonElement>('button[aria-label="Copy Payload"]');
  await act(async () => copy?.click());
  expect(writeText).toHaveBeenCalledWith(
    JSON.stringify({ at: "2026-10-21T10:40:00.000Z", count: 2 }, null, 2),
  );
});

it("parses JSON text into the tree and shows other text plain", async () => {
  const json = await mount(<TenonJsonViewer text='{"ok":true}' />);
  expect(json.textContent).toContain('"ok": true');
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const text = "POST /api/rpc 403\nreason: forbidden";
  const plain = await mount(<TenonJsonViewer text={text} label="Log" />);
  const pre = plain.querySelector("pre");
  expect(pre?.textContent).toBe(text);
  expect(pre?.getAttribute("aria-label")).toBe("Log");
  expect(plain.textContent).toContain("Text");
  // Scalar JSON text is not a tree either.
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const scalar = await mount(<TenonJsonViewer text="42" />);
  expect(scalar.querySelector("pre")?.textContent).toBe("42");
});

it("reads exactly like the JSON it copies once fully expanded, array items without indexes", async () => {
  const value = { list: [1, "a", { b: null }], empty: [], nested: { deep: { deeper: true } } };
  const container = await mount(
    <TenonJsonViewer value={value} defaultExpandDepth={Number.POSITIVE_INFINITY} />,
  );
  const text = container.querySelector('[role="group"]')?.textContent ?? "";
  expect(JSON.parse(text)).toStrictEqual(value);
  expect(text).not.toContain("0:");
});
