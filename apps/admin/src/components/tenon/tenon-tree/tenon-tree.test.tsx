// @vitest-environment jsdom
import { StrictMode, act, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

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

let root: Root | undefined;
let rerender: (children: ReactNode) => Promise<void> = async () => {};
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount(children: ReactNode) {
  const i18n = createI18n();
  await i18n.changeLanguage("en");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  rerender = async (next) => {
    await act(async () => root?.render(<I18nextProvider i18n={i18n}>{next}</I18nextProvider>));
  };
  await rerender(children);
  return container;
}

function rows() {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="treeitem"]'));
}
function rowNames() {
  return rows().map((element) => element.getAttribute("aria-label"));
}
function row(name: string) {
  const element = rows().find((candidate) => candidate.getAttribute("aria-label") === name);
  if (!element) {
    throw new Error(`Expected row ${name}`);
  }
  return element;
}
function part(name: string, selector: string) {
  const element = row(name).querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`Expected ${selector} in ${name}`);
  }
  return element;
}
function treeElement() {
  const element = document.querySelector<HTMLElement>('[role="tree"]');
  if (!element) {
    throw new Error("Expected the tree");
  }
  return element;
}
function click(element: Element) {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}
// A real key: keydown on the focused element, then the keyup the engine clears its keys on.
function press(key: string) {
  const target = document.activeElement ?? document.body;
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  });
}
function focusRow(name: string) {
  act(() => row(name).focus());
}
function deferred<T>() {
  return Promise.withResolvers<T>();
}

describe("expansion", () => {
  it("expands with the chevron and the arrow keys when uncontrolled", async () => {
    await mount(<TenonTree treeData={UNITS} defaultExpandedKeys={["hq"]} aria-label="Units" />);
    expect(rowNames()).toStrictEqual(["Head office", "East China", "South China"]);
    click(part("East China", "[data-tree-toggle]"));
    expect(row("East China").getAttribute("aria-expanded")).toBe("true");
    expect(rowNames()).toContain("Suzhou store");
    focusRow("East China");
    press("ArrowLeft");
    expect(row("East China").getAttribute("aria-expanded")).toBe("false");
    press("ArrowRight");
    expect(row("East China").getAttribute("aria-expanded")).toBe("true");
    press("ArrowRight");
    expect(document.activeElement).toBe(row("Shanghai store"));
    press("ArrowLeft");
    expect(document.activeElement).toBe(row("East China"));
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
    click(part("East China", "[data-tree-toggle]"));
    expect(change).toHaveBeenLastCalledWith(["hq", "east"]);
    expect(row("East China").getAttribute("aria-expanded")).toBe("false");
  });
});

describe("keyboard", () => {
  it("moves DOM focus and the keyboard ring to the next row at once", async () => {
    await mount(
      <StrictMode>
        <TenonTree treeData={UNITS} defaultExpandedKeys={["hq"]} aria-label="Units" />
      </StrictMode>,
    );
    focusRow("Head office");
    press("ArrowDown");
    // No timer has run: the row is focused and marked within the key's own event.
    expect(document.activeElement).toBe(row("East China"));
    expect(row("East China").hasAttribute("data-focused")).toBe(true);
    expect(row("East China").tabIndex).toBe(0);
    expect(row("Head office").hasAttribute("data-focused")).toBe(false);
    expect(treeElement().hasAttribute("data-keyboard")).toBe(true);
    press("End");
    expect(document.activeElement).toBe(row("South China"));
    expect(row("South China").hasAttribute("data-focused")).toBe(true);
    press("Home");
    expect(document.activeElement).toBe(row("Head office"));
    act(() => {
      treeElement().dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    });
    expect(treeElement().hasAttribute("data-keyboard")).toBe(false);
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
    focusRow("East China");
    press("s");
    expect(document.activeElement).toBe(row("South China"));
    now.mockReturnValue(2000);
    press("h");
    expect(document.activeElement).toBe(row("Head office"));
    now.mockReturnValue(3000);
    press("x");
    expect(document.activeElement).toBe(row("Head office"));
    press("ArrowDown");
    press("*");
    await act(async () => {});
    expect(row("East China").getAttribute("aria-expanded")).toBe("true");
    expect(row("South China").getAttribute("aria-expanded")).toBe("true");
    expect(loadChildren).toHaveBeenCalledTimes(1);
    expect(rowNames()).toContain("Guangzhou store");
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
    click(row("East China"));
    expect(change).toHaveBeenLastCalledWith("east", UNITS[0]?.children?.[0]);
    expect(row("East China").getAttribute("aria-selected")).toBe("true");
    expect(row("East China").getAttribute("aria-expanded")).toBe("false");
    click(part("East China", "[data-tree-toggle]"));
    expect(row("East China").getAttribute("aria-expanded")).toBe("true");
    expect(change).toHaveBeenCalledTimes(1);
    focusRow("Shanghai store");
    press("Enter");
    expect(row("Shanghai store").getAttribute("aria-selected")).toBe("true");
    expect(row("East China").getAttribute("aria-selected")).toBe("false");
    press("ArrowDown");
    press("ArrowDown");
    press(" ");
    expect(change).toHaveBeenLastCalledWith("suzhou", expect.objectContaining({ key: "suzhou" }));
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
    click(row("Hangzhou store"));
    focusRow("Shanghai store");
    press("ArrowDown");
    expect(document.activeElement).toBe(row("Hangzhou store"));
    expect(row("Hangzhou store").hasAttribute("data-disabled")).toBe(true);
    press("Enter");
    expect(change).not.toHaveBeenCalled();
    expect(row("Hangzhou store").getAttribute("aria-selected")).toBe("false");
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
    click(row("East China"));
    expect(row("East China").getAttribute("aria-expanded")).toBe("true");
    expect(row("East China").getAttribute("aria-selected")).toBe("false");
    focusRow("East China");
    press("Enter");
    expect(row("East China").getAttribute("aria-expanded")).toBe("false");
    press("Enter");
    click(row("Suzhou store"));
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
    click(part("East China", '[role="checkbox"]'));
    expect(change).toHaveBeenLastCalledWith(["east", "shanghai", "pudong", "jingan", "suzhou"]);
    expect(part("East China", '[role="checkbox"]').getAttribute("aria-checked")).toBe("true");
    expect(part("Head office", '[role="checkbox"]').getAttribute("aria-checked")).toBe("mixed");
    expect(part("Hangzhou store", '[role="checkbox"]').getAttribute("aria-checked")).toBe("false");
    expect(document.activeElement).toBe(row("East China"));
    click(row("Suzhou store"));
    expect(change).toHaveBeenLastCalledWith(["shanghai", "pudong", "jingan"]);
    expect(part("East China", '[role="checkbox"]').getAttribute("aria-checked")).toBe("mixed");
    focusRow("Suzhou store");
    press(" ");
    expect(change).toHaveBeenLastCalledWith(["east", "shanghai", "pudong", "jingan", "suzhou"]);
    const calls = change.mock.calls.length;
    click(row("East China"));
    expect(row("East China").getAttribute("aria-expanded")).toBe("false");
    expect(change).toHaveBeenCalledTimes(calls);
    // No screen-reader extras on items (D-394).
    expect(rows().some((element) => element.hasAttribute("aria-checked"))).toBe(false);
    expect(treeElement().hasAttribute("aria-multiselectable")).toBe(false);
  });

  it.each([
    ["parent", ["east"]],
    ["child", ["pudong", "jingan", "suzhou"]],
  ] as const)("reports the %s strategy's value", async (strategy, expected) => {
    const change = vi.fn<(keys: string[]) => void>();
    await mount(<CheckTree strategy={strategy} onChange={change} />);
    click(part("East China", '[role="checkbox"]'));
    expect(change).toHaveBeenLastCalledWith(expected);
  });

  it("checks exactly one node when strict", async () => {
    const change = vi.fn<(keys: string[]) => void>();
    await mount(<CheckTree strategy="child" isStrict onChange={change} />);
    click(part("East China", '[role="checkbox"]'));
    expect(change).toHaveBeenLastCalledWith(["east"]);
    expect(part("Head office", '[role="checkbox"]').getAttribute("aria-checked")).toBe("false");
    expect(part("Shanghai store", '[role="checkbox"]').getAttribute("aria-checked")).toBe("false");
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
    click(part("South China", '[role="checkbox"]'));
    expect(loadChildren).toHaveBeenCalledTimes(1);
    expect(change).not.toHaveBeenCalled();
    await act(async () => read.resolve(SOUTH_UNITS));
    expect(change).toHaveBeenLastCalledWith(["guangzhou", "shenzhen"]);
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
    click(part("South China", '[role="checkbox"]'));
    await act(async () => reads[0]?.reject(new Error("Unavailable")));
    expect(row("South China").dataset.load).toBe("error");
    expect(change).not.toHaveBeenCalled();
    const retry = Array.from(row("South China").querySelectorAll("button")).find(
      (button) => button.textContent === "Retry",
    );
    if (!retry) {
      throw new Error("Expected Retry");
    }
    click(retry);
    await act(async () => reads[1]?.resolve(SOUTH_UNITS));
    expect(change).toHaveBeenLastCalledWith(["guangzhou", "shenzhen"]);
    expect(part("South China", '[role="checkbox"]').getAttribute("aria-checked")).toBe("true");
    expect(part("Shenzhen store", '[role="checkbox"]').getAttribute("aria-checked")).toBe("true");
  });

  it("adds children that load after their parent was checked to the all value", async () => {
    const change = vi.fn<(keys: string[]) => void>();
    const read = deferred<Unit[]>();
    await mount(
      <CheckTree onChange={change} loadChildren={() => read.promise} expandedKeys={["hq"]} />,
    );
    click(part("South China", '[role="checkbox"]'));
    expect(change).toHaveBeenLastCalledWith(["south"]);
    click(part("South China", "[data-tree-toggle]"));
    await act(async () => read.resolve(SOUTH_UNITS));
    expect(change).toHaveBeenLastCalledWith(["south", "guangzhou", "shenzhen"]);
    expect(part("Shenzhen store", '[role="checkbox"]').getAttribute("aria-checked")).toBe("true");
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
    click(part("South China", "[data-tree-toggle]"));
    expect(row("South China").dataset.load).toBe("loading");
    await act(async () => reads[0]?.reject(new Error("Unavailable")));
    expect(row("South China").dataset.load).toBe("error");
    expect(row("South China").getAttribute("aria-expanded")).toBe("false");
    expect(row("South China").textContent).toContain("Couldn't load");
    const retry = Array.from(row("South China").querySelectorAll("button")).find(
      (button) => button.textContent === "Retry",
    );
    if (!retry) {
      throw new Error("Expected Retry");
    }
    click(retry);
    expect(loadChildren).toHaveBeenCalledTimes(2);
    expect(row("South China").dataset.load).toBe("loading");
    await act(async () => reads[1]?.resolve(SOUTH_UNITS));
    expect(row("South China").hasAttribute("data-load")).toBe(false);
    expect(
      ["Guangzhou store", "Shenzhen store"].map((name) => [
        row(name).getAttribute("aria-level"),
        row(name).getAttribute("aria-posinset"),
        row(name).getAttribute("aria-setsize"),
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
    await mount(<SearchTree searchValue="" />);
    focusRow("Suzhou store");
    await rerender(<SearchTree searchValue="pudong" />);
    expect(rowNames()).toStrictEqual([
      "Head office",
      "East China",
      "Shanghai store",
      "Pudong branch",
    ]);
    expect(row("Pudong branch").querySelector("mark")?.textContent).toBe("Pudong");
    // The focused row was filtered out, so its nearest visible ancestor becomes the tab stop.
    expect(row("East China").tabIndex).toBe(0);
    await rerender(<SearchTree searchValue="" />);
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
    expect(row("Shanghai store").getAttribute("aria-expanded")).toBe("false");
    click(part("Shanghai store", "[data-tree-toggle]"));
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
    const container = await mount(<SearchTree searchValue="xyz" onClear={clear} />);
    expect(treeElement().hidden).toBe(true);
    const empty = container.querySelector<HTMLElement>('[data-slot="empty"]');
    expect(empty?.dataset.size).toBe("compact");
    expect(empty?.textContent).toContain("No matching items");
    const button = empty?.querySelector("button");
    if (!button) {
      throw new Error("Expected Clear search");
    }
    expect(button.textContent).toBe("Clear search");
    click(button);
    expect(clear).toHaveBeenCalledTimes(1);
  });
});
