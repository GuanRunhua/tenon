import { StrictMode, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonTree } from "./tenon-tree.tsx";
import type { TreeCheckedStrategy } from "./types/tenon-tree.types.ts";

type Unit = { key: string; title: string; children?: Unit[]; isLeaf?: boolean; disabled?: boolean };

const UNITS: Unit[] = [
  {
    key: "hq",
    title: "Head office",
    children: [
      {
        key: "east",
        title: "East China",
        children: [
          {
            key: "shanghai",
            title: "Shanghai store",
            children: [
              { key: "pudong", title: "Pudong branch" },
              { key: "jingan", title: "Jing'an branch" },
            ],
          },
          { key: "hangzhou", title: "Hangzhou store", disabled: true },
          { key: "suzhou", title: "Suzhou store" },
        ],
      },
      { key: "south", title: "South China", isLeaf: false },
    ],
  },
];
const SOUTH_UNITS: Unit[] = [
  { key: "guangzhou", title: "Guangzhou store" },
  { key: "shenzhen", title: "Shenzhen store" },
];

afterEach(() => {
  vi.useRealTimers();
});

async function mount(children: ReactNode) {
  const i18n = createI18n();
  await i18n.changeLanguage("en");
  const wrap = (next: ReactNode) => <I18nextProvider i18n={i18n}>{next}</I18nextProvider>;
  const screen = await render(wrap(children));
  return { rerender: (next: ReactNode) => screen.rerender(wrap(next)) };
}

function row(name: string) {
  return page.getByRole("treeitem", { name, exact: true });
}
function rowNames() {
  return page
    .getByRole("treeitem")
    .elements()
    .map((element) => element.getAttribute("aria-label"));
}
function checkbox(name: string) {
  return page.getByRole("checkbox", { name, exact: true });
}
// The chevron is hidden from the accessibility tree, so no locator reaches it.
function toggle(name: string) {
  const element = row(name).element().querySelector("[data-tree-toggle]");
  if (!element) {
    throw new Error(`Expected the chevron of ${name}`);
  }
  return page.elementLocator(element);
}
function retry(name: string) {
  return row(name).getByRole("button", { name: "Retry", exact: true });
}
function deferred<T>() {
  return Promise.withResolvers<T>();
}

describe("expansion", () => {
  it("expands with the chevron and the arrow keys when uncontrolled", async () => {
    await mount(<TenonTree treeData={UNITS} defaultExpandedKeys={["hq"]} aria-label="Units" />);
    expect(rowNames()).toStrictEqual(["Head office", "East China", "South China"]);
    await userEvent.click(toggle("East China"));
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "true");
    await expect.element(row("Suzhou store")).toBeInTheDocument();
    row("East China").element().focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(row("Shanghai store")).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(row("East China")).toHaveFocus();
  });

  it("reports expansion to a controlled owner and shows only the owner's keys", async () => {
    const change = vi.fn<(keys: string[]) => void>();
    await mount(
      <TenonTree
        treeData={UNITS}
        expandedKeys={["hq"]}
        onExpandedKeysChange={change}
        aria-label="Units"
      />,
    );
    await userEvent.click(toggle("East China"));
    expect(change).toHaveBeenLastCalledWith(["hq", "east"]);
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "false");
  });
});

describe("keyboard", () => {
  it("moves DOM focus and the keyboard ring to the next row at once", async () => {
    // A stopped clock: the engine's own deferred focus is a timeout, which never runs here.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await mount(
      <StrictMode>
        <TenonTree treeData={UNITS} defaultExpandedKeys={["hq"]} aria-label="Units" />
      </StrictMode>,
    );
    const tree = page.getByRole("tree", { name: "Units" }).element();
    row("Head office").element().focus();
    await userEvent.keyboard("{ArrowDown}");
    const east = row("East China").element();
    expect(document.activeElement).toBe(east);
    expect(east.hasAttribute("data-focused")).toBe(true);
    expect(east.tabIndex).toBe(0);
    expect(row("Head office").element().hasAttribute("data-focused")).toBe(false);
    expect(tree.hasAttribute("data-keyboard")).toBe(true);
    // The ring is drawn on the focused row while the keyboard drives the tree.
    expect(getComputedStyle(east).outlineStyle).toBe("solid");
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(row("South China").element());
    expect(row("South China").element().hasAttribute("data-focused")).toBe(true);
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(row("Head office").element());
    vi.useRealTimers();
    // A pointer turns the ring off: the row it focuses shows none.
    await userEvent.click(row("East China"));
    await expect.element(row("East China")).toHaveFocus();
    expect(tree.hasAttribute("data-keyboard")).toBe(false);
    expect(getComputedStyle(row("East China").element()).outlineStyle).toBe("none");
  });

  it("moves by type-ahead and expands sibling folders with *", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1000);
    const loadChildren = vi.fn<(node: Unit) => Promise<Unit[]>>(async () => SOUTH_UNITS);
    await mount(
      <TenonTree
        treeData={UNITS}
        defaultExpandedKeys={["hq"]}
        loadChildren={loadChildren}
        aria-label="Units"
      />,
    );
    row("East China").element().focus();
    await userEvent.keyboard("s");
    await expect.element(row("South China")).toHaveFocus();
    now.mockReturnValue(2000);
    await userEvent.keyboard("h");
    await expect.element(row("Head office")).toHaveFocus();
    now.mockReturnValue(3000);
    await userEvent.keyboard("x");
    await expect.element(row("Head office")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(row("East China")).toHaveFocus();
    await userEvent.keyboard("*");
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "true");
    await expect.element(row("South China")).toHaveAttribute("aria-expanded", "true");
    await expect.element(row("Guangzhou store")).toBeInTheDocument();
    expect(loadChildren).toHaveBeenCalledTimes(1);
  });
});

describe("single selection", () => {
  it("selects with a row click, Enter and Space, while the chevron only expands", async () => {
    const change = vi.fn<(key: string, node: Unit) => void>();
    await mount(
      <TenonTree
        treeData={UNITS}
        defaultExpandedKeys={["hq"]}
        onSelectedKeyChange={change}
        aria-label="Units"
      />,
    );
    await userEvent.click(row("East China"));
    expect(change).toHaveBeenLastCalledWith("east", UNITS[0]?.children?.[0]);
    await expect.element(row("East China")).toHaveAttribute("aria-selected", "true");
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle("East China"));
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "true");
    expect(change).toHaveBeenCalledTimes(1);
    row("Shanghai store").element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(row("Shanghai store")).toHaveAttribute("aria-selected", "true");
    await expect.element(row("East China")).toHaveAttribute("aria-selected", "false");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await expect.element(row("Suzhou store")).toHaveFocus();
    await userEvent.keyboard(" ");
    expect(change).toHaveBeenLastCalledWith("suzhou", expect.objectContaining({ key: "suzhou" }));
    await expect.element(row("Suzhou store")).toHaveAttribute("aria-selected", "true");
  });

  it("keeps a disabled node focusable but never selects it", async () => {
    const change = vi.fn<(key: string, node: Unit) => void>();
    await mount(
      <TenonTree
        treeData={UNITS}
        defaultExpandedKeys={["hq", "east"]}
        onSelectedKeyChange={change}
        aria-label="Units"
      />,
    );
    await userEvent.click(row("Hangzhou store"));
    row("Shanghai store").element().focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(row("Hangzhou store")).toHaveFocus();
    await expect.element(row("Hangzhou store")).toHaveAttribute("data-disabled");
    await userEvent.keyboard("{Enter}");
    expect(change).not.toHaveBeenCalled();
    await expect.element(row("Hangzhou store")).toHaveAttribute("aria-selected", "false");
  });

  it("with leafOnly, expands parents on click and Enter and selects leaves", async () => {
    const change = vi.fn<(key: string, node: Unit) => void>();
    await mount(
      <TenonTree
        treeData={UNITS}
        defaultExpandedKeys={["hq"]}
        leafOnly
        onSelectedKeyChange={change}
        aria-label="Units"
      />,
    );
    await userEvent.click(row("East China"));
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "true");
    await expect.element(row("East China")).toHaveAttribute("aria-selected", "false");
    row("East China").element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard("{Enter}");
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(row("Suzhou store"));
    expect(change).toHaveBeenCalledExactlyOnceWith(
      "suzhou",
      expect.objectContaining({ key: "suzhou" }),
    );
  });
});

// A checkbox tree whose owner keeps the value, as a page or form does.
function CheckTree({
  strategy,
  isStrict = false,
  onChange,
  loadChildren,
  expandedKeys = ["hq", "east"],
}: {
  strategy?: TreeCheckedStrategy;
  isStrict?: boolean;
  onChange: (keys: string[]) => void;
  loadChildren?: (node: Unit) => Promise<Unit[]>;
  expandedKeys?: string[];
}) {
  const [value, setValue] = useState<string[]>([]);
  return (
    <TenonTree
      treeData={UNITS}
      defaultExpandedKeys={expandedKeys}
      loadChildren={loadChildren}
      checkable
      checkStrictly={isStrict}
      checkedStrategy={strategy}
      checkedKeys={value}
      onCheckedKeysChange={(keys) => {
        onChange(keys);
        setValue(keys);
      }}
      aria-label="Units"
    />
  );
}

describe("checkboxes", () => {
  it("expands with a parent row, checks a branch with its checkbox and toggles a leaf row", async () => {
    const change = vi.fn<(keys: string[]) => void>();
    await mount(<CheckTree onChange={change} />);
    await userEvent.click(checkbox("East China"));
    expect(change).toHaveBeenLastCalledWith(["east", "shanghai", "pudong", "jingan", "suzhou"]);
    await expect.element(checkbox("East China")).toHaveAttribute("aria-checked", "true");
    await expect.element(checkbox("Head office")).toHaveAttribute("aria-checked", "mixed");
    await expect.element(checkbox("Hangzhou store")).toHaveAttribute("aria-checked", "false");
    await expect.element(row("East China")).toHaveFocus();
    await userEvent.click(row("Suzhou store"));
    expect(change).toHaveBeenLastCalledWith(["shanghai", "pudong", "jingan"]);
    await expect.element(checkbox("East China")).toHaveAttribute("aria-checked", "mixed");
    row("Suzhou store").element().focus();
    await userEvent.keyboard(" ");
    expect(change).toHaveBeenLastCalledWith(["east", "shanghai", "pudong", "jingan", "suzhou"]);
    const calls = change.mock.calls.length;
    await userEvent.click(row("East China"));
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "false");
    expect(change).toHaveBeenCalledTimes(calls);
    // No screen-reader extras on items (D-394).
    const items = page.getByRole("treeitem").elements();
    expect(items).toHaveLength(3);
    expect(items.some((element) => element.hasAttribute("aria-checked"))).toBe(false);
    await expect
      .element(page.getByRole("tree", { name: "Units" }))
      .not.toHaveAttribute("aria-multiselectable");
  });

  it.each([
    ["parent", ["east"]],
    ["child", ["pudong", "jingan", "suzhou"]],
  ] as const)("reports the %s strategy's value", async (strategy, expected) => {
    const change = vi.fn<(keys: string[]) => void>();
    await mount(<CheckTree strategy={strategy} onChange={change} />);
    await userEvent.click(checkbox("East China"));
    expect(change).toHaveBeenLastCalledWith(expected);
  });

  it("checks exactly one node when strict", async () => {
    const change = vi.fn<(keys: string[]) => void>();
    await mount(<CheckTree strategy="child" isStrict onChange={change} />);
    await userEvent.click(checkbox("East China"));
    expect(change).toHaveBeenLastCalledWith(["east"]);
    await expect.element(checkbox("East China")).toHaveAttribute("aria-checked", "true");
    await expect.element(checkbox("Head office")).toHaveAttribute("aria-checked", "false");
    await expect.element(checkbox("Shanghai store")).toHaveAttribute("aria-checked", "false");
  });

  it("loads an unloaded branch before the child strategy checks it", async () => {
    const change = vi.fn<(keys: string[]) => void>();
    const read = deferred<Unit[]>();
    const loadChildren = vi.fn<(node: Unit) => Promise<Unit[]>>(() => read.promise);
    await mount(
      <CheckTree
        strategy="child"
        onChange={change}
        loadChildren={loadChildren}
        expandedKeys={["hq"]}
      />,
    );
    await userEvent.click(checkbox("South China"));
    expect(loadChildren).toHaveBeenCalledTimes(1);
    expect(change).not.toHaveBeenCalled();
    read.resolve(SOUTH_UNITS);
    await expect.poll(() => change.mock.lastCall).toStrictEqual([["guangzhou", "shenzhen"]]);
  });

  it("keeps the child strategy's check through a failed load and applies it after Retry", async () => {
    const change = vi.fn<(keys: string[]) => void>();
    const reads = [deferred<Unit[]>(), deferred<Unit[]>()];
    let attempt = 0;
    const loadChildren = vi.fn<(node: Unit) => Promise<Unit[]>>(() => {
      const read = reads[attempt];
      attempt += 1;
      if (!read) {
        throw new Error("Unexpected read");
      }
      return read.promise;
    });
    await mount(
      <CheckTree
        strategy="child"
        onChange={change}
        loadChildren={loadChildren}
        expandedKeys={["hq"]}
      />,
    );
    await userEvent.click(checkbox("South China"));
    reads[0]?.reject(new Error("Unavailable"));
    await expect.element(row("South China")).toHaveAttribute("data-load", "error");
    expect(change).not.toHaveBeenCalled();
    await userEvent.click(retry("South China"));
    reads[1]?.resolve(SOUTH_UNITS);
    await expect.poll(() => change.mock.lastCall).toStrictEqual([["guangzhou", "shenzhen"]]);
    await expect.element(checkbox("South China")).toHaveAttribute("aria-checked", "true");
    await expect.element(checkbox("Shenzhen store")).toHaveAttribute("aria-checked", "true");
  });

  it("adds children that load after their parent was checked to the all value", async () => {
    const change = vi.fn<(keys: string[]) => void>();
    const read = deferred<Unit[]>();
    await mount(
      <CheckTree onChange={change} loadChildren={() => read.promise} expandedKeys={["hq"]} />,
    );
    await userEvent.click(checkbox("South China"));
    expect(change).toHaveBeenLastCalledWith(["south"]);
    await userEvent.click(toggle("South China"));
    read.resolve(SOUTH_UNITS);
    await expect
      .poll(() => change.mock.lastCall)
      .toStrictEqual([["south", "guangzhou", "shenzhen"]]);
    await expect.element(checkbox("Shenzhen store")).toHaveAttribute("aria-checked", "true");
  });
});

describe("lazy loading", () => {
  it("shows the loading row, a row error with Retry, and the loaded children", async () => {
    const reads = [deferred<Unit[]>(), deferred<Unit[]>()];
    let attempt = 0;
    const loadChildren = vi.fn<(node: Unit) => Promise<Unit[]>>(() => {
      const read = reads[attempt];
      attempt += 1;
      if (!read) {
        throw new Error("Unexpected read");
      }
      return read.promise;
    });
    await mount(
      <TenonTree
        treeData={UNITS}
        defaultExpandedKeys={["hq"]}
        loadChildren={loadChildren}
        aria-label="Units"
      />,
    );
    await userEvent.click(toggle("South China"));
    await expect.element(row("South China")).toHaveAttribute("data-load", "loading");
    reads[0]?.reject(new Error("Unavailable"));
    await expect.element(row("South China")).toHaveAttribute("data-load", "error");
    await expect.element(row("South China")).toHaveAttribute("aria-expanded", "false");
    await expect.element(row("South China")).toMatchTextContent("Couldn't load");
    await userEvent.click(retry("South China"));
    expect(loadChildren).toHaveBeenCalledTimes(2);
    await expect.element(row("South China")).toHaveAttribute("data-load", "loading");
    reads[1]?.resolve(SOUTH_UNITS);
    await expect.element(row("Shenzhen store")).toBeInTheDocument();
    await expect.element(row("South China")).not.toHaveAttribute("data-load");
    expect(
      ["Guangzhou store", "Shenzhen store"].map((name) => [
        row(name).element().getAttribute("aria-level"),
        row(name).element().getAttribute("aria-posinset"),
        row(name).element().getAttribute("aria-setsize"),
      ]),
    ).toStrictEqual([
      ["3", "1", "2"],
      ["3", "2", "2"],
    ]);
  });
});

describe("search", () => {
  function SearchTree({ searchValue, onClear }: { searchValue: string; onClear?: () => void }) {
    return (
      <TenonTree
        treeData={UNITS}
        defaultExpandedKeys={["hq", "east"]}
        searchValue={searchValue}
        onClearSearch={onClear}
        aria-label="Units"
      />
    );
  }

  it("keeps matches with their ancestors and restores the tree when cleared", async () => {
    const screen = await mount(<SearchTree searchValue="" />);
    row("Suzhou store").element().focus();
    await screen.rerender(<SearchTree searchValue="pudong" />);
    await expect.element(row("Suzhou store")).not.toBeInTheDocument();
    expect(rowNames()).toStrictEqual([
      "Head office",
      "East China",
      "Shanghai store",
      "Pudong branch",
    ]);
    // The match is marked; no locator reaches a `mark`.
    expect(row("Pudong branch").element().querySelector("mark")?.textContent).toBe("Pudong");
    // The focused row was filtered out, so its nearest visible ancestor becomes the tab stop.
    await expect.element(row("East China")).toHaveAttribute("tabindex", "0");
    await screen.rerender(<SearchTree searchValue="" />);
    await expect.element(row("Suzhou store")).toBeInTheDocument();
    expect(rowNames()).toStrictEqual([
      "Head office",
      "East China",
      "Shanghai store",
      "Hangzhou store",
      "Suzhou store",
      "South China",
    ]);
  });

  it("keeps a matched branch collapsed but expandable", async () => {
    await mount(<SearchTree searchValue="shanghai" />);
    await expect.element(row("Shanghai store")).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle("Shanghai store"));
    await expect.element(row("Jing'an branch")).toBeInTheDocument();
    expect(rowNames()).toStrictEqual([
      "Head office",
      "East China",
      "Shanghai store",
      "Pudong branch",
      "Jing'an branch",
    ]);
  });

  it("shows the compact empty state with Clear search when nothing matches", async () => {
    const clear = vi.fn<() => void>();
    await mount(<SearchTree searchValue="xyz" onClear={clear} />);
    // The rowless tree is hidden, so it is not announced as an empty tree.
    const tree = page.getByRole("tree", { name: "Units", includeHidden: true });
    await expect.element(tree).toBeInTheDocument();
    await expect.element(tree).not.toBeVisible();
    await expect.element(page.getByRole("tree", { name: "Units" })).not.toBeInTheDocument();
    const button = page.getByRole("button", { name: "Clear search", exact: true });
    // The empty state has no role; `data-size` selects the primitive's compact recipe.
    const empty = button.element().closest('[data-slot="empty"]');
    expect(empty?.getAttribute("data-size")).toBe("compact");
    expect(empty?.textContent).toMatch(/No matching items/);
    await userEvent.click(button);
    expect(clear).toHaveBeenCalledTimes(1);
  });
});
