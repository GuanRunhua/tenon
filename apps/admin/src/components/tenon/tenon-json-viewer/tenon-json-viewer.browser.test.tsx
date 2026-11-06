import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonJsonViewer } from "./tenon-json-viewer.tsx";

afterEach(() => {
  vi.restoreAllMocks();
});

async function createLanguage(language = "en") {
  const i18n = createI18n();
  if (language !== "en") {
    await i18n.loadLanguages(language);
    await i18n.changeLanguage(language);
  }
  return i18n;
}

async function mount(element: ReactNode, language = "en") {
  const i18n = await createLanguage(language);
  return render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}

// Each fold toggle as its name and whether it is open.
function readToggles(scope: Locator) {
  return scope
    .getByRole("button")
    .elements()
    .filter((button) => button.hasAttribute("aria-expanded"))
    .map((button) => [button.getAttribute("aria-label"), button.getAttribute("aria-expanded")]);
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
    const screen = await mount(<TenonJsonViewer value={value} />);
    await expect.element(screen.getByRole("code")).toHaveTextContent(text);
    await expect.element(screen.getByRole("group")).not.toBeInTheDocument();
    await screen.unmount();
  }
  const empty = await mount(<TenonJsonViewer value={null} />);
  expect(empty.container.textContent).toBe("—Empty");
  await empty.unmount();
  // 49 characters with the quotes: past the inline limit.
  const long = await mount(<TenonJsonViewer value={"x".repeat(47)} label="Note" />);
  await expect.element(long.getByRole("group", { name: "Note" })).toBeVisible();
  await expect.element(long.getByRole("code")).not.toBeInTheDocument();
});

it("opens containers to the default depth and folds, expands and collapses all", async () => {
  const screen = await mount(<TenonJsonViewer value={FORM_STATE} defaultExpandDepth={1} />);
  await expect.element(screen.getByText("Object · 3 keys", { exact: true })).toBeVisible();
  expect(readToggles(screen.locator)).toStrictEqual([
    ["root", "true"],
    ["values", "false"],
  ]);
  // A folded container shows its size after the closing bracket.
  expect(screen.container.textContent).toContain('"values": {…},3 keys');

  await userEvent.click(screen.getByRole("button", { name: "values", exact: true }));
  await expect
    .poll(() => readToggles(screen.locator))
    .toStrictEqual([
      ["root", "true"],
      ["values", "true"],
      ["roles", "false"],
      ["preferences", "false"],
    ]);

  await userEvent.click(screen.getByRole("button", { name: "Expand all", exact: true }));
  await expect.poll(() => readToggles(screen.locator)).toHaveLength(4);
  expect(readToggles(screen.locator).every(([, expanded]) => expanded === "true")).toBe(true);
  expect(screen.container.textContent).toContain('"locale": "en"');
  await userEvent.click(screen.getByRole("button", { name: "Collapse all", exact: true }));
  await expect.poll(() => readToggles(screen.locator)).toStrictEqual([["root", "false"]]);
  // Collapse all also forgets the reader's own folds: reopening the root shows "values" folded.
  await userEvent.click(screen.getByRole("button", { name: "root", exact: true }));
  await expect
    .poll(() => readToggles(screen.locator))
    .toStrictEqual([
      ["root", "true"],
      ["values", "false"],
    ]);
});

it("keeps the reader's folds when the value updates and names the root in the active language", async () => {
  const screen = await mount(<TenonJsonViewer value={FORM_STATE} />, "zh-CN");
  expect(readToggles(screen.locator)[0]).toStrictEqual(["根节点", "true"]);
  const roles = screen.getByRole("button", { name: "roles", exact: true });
  await userEvent.click(roles);
  await expect.element(roles).toHaveAttribute("aria-expanded", "true");
  await screen.rerender(
    <I18nextProvider i18n={await createLanguage()}>
      <TenonJsonViewer value={{ ...FORM_STATE, isSubmitting: true }} />
    </I18nextProvider>,
  );
  await expect.element(screen.getByRole("button", { name: "root", exact: true })).toBeVisible();
  expect(screen.container.textContent).toContain('"isSubmitting": true');
  await expect.element(roles).toHaveAttribute("aria-expanded", "true");
});

it("shows values as JSON writes them and copies the indented JSON", async () => {
  // A real write needs a clipboard permission shared by every page of the browser; the copy reaches
  // the platform API, whose answer is stubbed.
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const value = {
    at: new Date("2026-10-21T10:40:00Z"),
    skipped: undefined,
    count: 2,
    lines: Array.from({ length: 20 }, (_, index) => index),
  };
  const screen = await mount(<TenonJsonViewer value={value} label="Payload" maxHeight="12rem" />);
  expect(screen.container.textContent).toContain('"at": "2026-10-21T10:40:00.000Z"');
  expect(screen.container.textContent).not.toContain("skipped");
  const scroller = screen.getByRole("group", { name: "Payload" });
  // Content past the height scrolls inside the region, which the keyboard reaches.
  await expect.poll(() => scroller.element().getBoundingClientRect().height).toBe(192);
  expect(scroller.element().scrollHeight).toBeGreaterThan(192);
  const copy = screen.getByRole("button", { name: "Copy Payload", exact: true });
  const copyButton = copy.element();
  await userEvent.click(copy);
  await expect
    .poll(() => writeText.mock.calls)
    .toStrictEqual([
      [JSON.stringify({ at: "2026-10-21T10:40:00.000Z", count: 2, lines: value.lines }, null, 2)],
    ]);
  // The name changes once copied, so the press is followed on its element.
  expect(document.activeElement).toBe(copyButton);
  await userEvent.tab();
  await expect.element(scroller).toHaveFocus();
});

it("parses JSON text into the tree and shows other text plain", async () => {
  const json = await mount(<TenonJsonViewer text='{"ok":true}' />);
  expect(json.container.textContent).toContain('"ok": true');
  await json.unmount();

  const text = "POST /api/rpc 403\nreason: forbidden";
  const plain = await mount(<TenonJsonViewer text={text} label="Log" />);
  const pre = plain.getByRole("group", { name: "Log" });
  expect(pre.element().tagName).toBe("PRE");
  expect(pre.element().textContent).toBe(text);
  await expect.element(plain.getByText("Text", { exact: true })).toBeVisible();
  await plain.unmount();
  // Scalar JSON text is not a tree either.
  const scalar = await mount(<TenonJsonViewer text="42" />);
  const scalarPre = scalar.getByRole("group");
  expect(scalarPre.element().tagName).toBe("PRE");
  expect(scalarPre.element().textContent).toBe("42");
});

it("reads exactly like the JSON it copies once fully expanded, array items without indexes", async () => {
  const value = { list: [1, "a", { b: null }], empty: [], nested: { deep: { deeper: true } } };
  const screen = await mount(
    <TenonJsonViewer value={value} defaultExpandDepth={Number.POSITIVE_INFINITY} />,
  );
  const text = screen.getByRole("group").element().textContent ?? "";
  expect(JSON.parse(text)).toStrictEqual(value);
  expect(text).not.toContain("0:");
});
