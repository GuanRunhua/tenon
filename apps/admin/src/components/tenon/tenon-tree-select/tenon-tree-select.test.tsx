// @vitest-environment jsdom
import { act, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { TreeCheckedStrategy } from "#/components/tenon/tenon-tree/types/tenon-tree.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonTreeSelect } from "./tenon-tree-select.tsx";
import type { TreeSelectDisplay } from "./types/tenon-tree-select.types.ts";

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
const EAST_BRANCH = ["east", "shanghai", "pudong", "jingan", "suzhou"];

let root: Root | undefined;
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
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{children}</I18nextProvider>));
}

// The field's box and the trigger that covers it.
function box() {
  const element = document.querySelector<HTMLElement>(".tenon-tree-select");
  if (!element) {
    throw new Error("Expected the field");
  }
  return element;
}
function trigger() {
  const element = box().querySelector<HTMLButtonElement>(":scope > button");
  if (!element) {
    throw new Error("Expected the trigger");
  }
  return element;
}
function searchInput() {
  return document.querySelector<HTMLInputElement>(
    '[data-slot="popover-content"] input[type="search"]',
  );
}
function rows() {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="treeitem"]'));
}
function row(name: string) {
  const element = rows().find((candidate) => candidate.getAttribute("aria-label") === name);
  if (!element) {
    throw new Error(`Expected row ${name}`);
  }
  return element;
}
function chevron(name: string) {
  const element = row(name).querySelector<HTMLElement>("[data-tree-toggle]");
  if (!element) {
    throw new Error(`Expected the chevron of ${name}`);
  }
  return element;
}
function tags() {
  return Array.from(box().querySelectorAll<HTMLElement>('[data-slot="tree-select-tag"]'));
}
function tagTexts() {
  return tags().map((tag) => tag.textContent);
}
function button(name: string, scope: ParentNode = document) {
  const element = Array.from(scope.querySelectorAll<HTMLButtonElement>("button")).find(
    (candidate) => accessibleName(candidate) === name || candidate.textContent === name,
  );
  if (!element) {
    throw new Error(`Expected button ${name}`);
  }
  return element;
}
// jsdom computes no accessible names: join the parts aria-labelledby points at, each its
// aria-label or else its text, as an element naming itself does; else the aria-label.
function accessibleName(element: Element) {
  const ids = element.getAttribute("aria-labelledby");
  if (ids) {
    return ids
      .split(" ")
      .map((id) => {
        const part = document.getElementById(id);
        return part?.getAttribute("aria-label") ?? part?.textContent ?? "";
      })
      .join(" ");
  }
  return element.getAttribute("aria-label") ?? "";
}
async function click(element: HTMLElement) {
  await act(async () => element.click());
}
async function press(key: string, target: Element | null = document.activeElement) {
  await act(async () => {
    target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  });
}
async function type(input: HTMLInputElement, text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  });
}
// Base UI moves focus into an opening popup on the next animation frame.
async function open() {
  await click(trigger());
  await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  expect(document.activeElement).toBe(searchInput());
}

function Single({
  initial = null,
  onChange,
  display,
  leafOnly,
  disabled,
  readOnly,
  loadChildren,
  valueLabels,
}: {
  initial?: string | null;
  onChange?: (value: string | null) => void;
  display?: TreeSelectDisplay;
  leafOnly?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  loadChildren?: (node: Unit) => Promise<Unit[]>;
  valueLabels?: Record<string, string>;
}) {
  const [value, setValue] = useState(initial);
  return (
    <TenonTreeSelect
      treeData={UNITS}
      loadChildren={loadChildren}
      valueLabels={valueLabels}
      aria-label="Unit"
      placeholder="Pick a unit"
      allowClear
      display={display}
      leafOnly={leafOnly}
      disabled={disabled}
      readOnly={readOnly}
      value={value}
      onValueChange={(next) => {
        onChange?.(next);
        setValue(next);
      }}
    />
  );
}

function Multiple({
  initial = [],
  onChange,
  strategy,
  disabled,
  readOnly,
  valueLabels,
}: {
  initial?: string[];
  onChange?: (value: string[]) => void;
  strategy?: TreeCheckedStrategy;
  disabled?: boolean;
  readOnly?: boolean;
  valueLabels?: Record<string, string>;
}) {
  const [value, setValue] = useState(initial);
  return (
    <TenonTreeSelect
      treeData={UNITS}
      valueLabels={valueLabels}
      aria-label="Units"
      multiple
      allowClear
      checkedStrategy={strategy}
      disabled={disabled}
      readOnly={readOnly}
      value={value}
      onValueChange={(next) => {
        onChange?.(next);
        setValue(next);
      }}
    />
  );
}

describe("single", () => {
  it("shows the path, enters the tree from the search and closes on Enter", async () => {
    const change = vi.fn<(value: string | null) => void>();
    await mount(<Single initial="pudong" onChange={change} />);
    expect(box().textContent).toBe(
      "Head office / East China / Shanghai store\u00a0/\u00a0Pudong branch",
    );
    expect(accessibleName(trigger())).toBe(
      "Unit Head office / East China / Shanghai store\u00a0/\u00a0Pudong branch",
    );
    await open();
    // Opening expands the path to the selected node.
    expect(row("Pudong branch").getAttribute("aria-level")).toBe("4");
    await press("ArrowDown");
    expect(document.activeElement).toBe(row("Pudong branch"));
    expect(row("Pudong branch").hasAttribute("data-focused")).toBe(true);
    await press("ArrowDown");
    expect(document.activeElement).toBe(row("Jing'an branch"));
    await press("Enter");
    expect(change).toHaveBeenCalledExactlyOnceWith("jingan");
    expect(searchInput()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(box().textContent).toContain("Jing'an branch");
  });

  it("returns to the search from the first row and closes on Escape without a change", async () => {
    const change = vi.fn<(value: string | null) => void>();
    await mount(<Single initial="pudong" onChange={change} />);
    await open();
    const search = searchInput();
    if (!search) {
      throw new Error("Expected the search");
    }
    await type(search, "suzhou");
    expect(rows().map((element) => element.getAttribute("aria-label"))).toStrictEqual([
      "Head office",
      "East China",
      "Suzhou store",
    ]);
    // Enter with a search moves to the first match.
    await press("Enter");
    expect(document.activeElement).toBe(row("Suzhou store"));
    await press("ArrowUp");
    await press("ArrowUp");
    expect(document.activeElement).toBe(row("Head office"));
    await press("ArrowUp");
    expect(document.activeElement).toBe(search);
    await press("Escape");
    expect(searchInput()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(change).not.toHaveBeenCalled();
  });

  it("shows the compact empty state, whose Clear search refocuses the search", async () => {
    await mount(<Single />);
    await open();
    const search = searchInput();
    if (!search) {
      throw new Error("Expected the search");
    }
    await type(search, "xyz");
    const empty = document.querySelector<HTMLElement>('[data-slot="empty"]');
    expect(empty?.dataset.size).toBe("compact");
    await click(button("Clear search", empty ?? document));
    expect(search.value).toBe("");
    expect(document.activeElement).toBe(search);
    expect(rows()).toHaveLength(1);
  });

  it("clears to null from the field and keeps focus on the trigger", async () => {
    const change = vi.fn<(value: string | null) => void>();
    await mount(<Single initial="suzhou" onChange={change} />);
    await click(button("Clear Unit", box()));
    expect(change).toHaveBeenCalledExactlyOnceWith(null);
    expect(box().textContent).toBe("Pick a unit");
    expect(document.activeElement).toBe(trigger());
    expect(box().querySelector("[data-tree-select-clear]")).toBeNull();
  });

  it("shows the name alone when asked", async () => {
    await mount(<Single initial="pudong" display="name" />);
    expect(box().textContent).toBe("Pudong branch");
  });

  it("with leafOnly, expands a parent on click and keeps the popup open", async () => {
    const change = vi.fn<(value: string | null) => void>();
    await mount(<Single leafOnly onChange={change} />);
    await open();
    await click(row("Head office"));
    await click(row("East China"));
    expect(row("East China").getAttribute("aria-expanded")).toBe("true");
    expect(change).not.toHaveBeenCalled();
    await click(row("Suzhou store"));
    expect(change).toHaveBeenCalledExactlyOnceWith("suzhou");
    expect(searchInput()).toBeNull();
  });

  it("names nodes loaded in the popup in the field", async () => {
    const read = Promise.withResolvers<Unit[]>();
    await mount(<Single loadChildren={() => read.promise} />);
    await open();
    // In single mode a row click selects, so the chevrons expand.
    await click(chevron("Head office"));
    await click(chevron("South China"));
    await act(async () => read.resolve(SOUTH_UNITS));
    await click(row("Guangzhou store"));
    expect(box().textContent).toBe("Head office / South China\u00a0/\u00a0Guangzhou store");
  });
});

describe("multiple", () => {
  it("checks in the popup, which stays open, and shows the strategy's value as tags", async () => {
    const change = vi.fn<(value: string[]) => void>();
    await mount(<Multiple strategy="parent" onChange={change} />);
    await open();
    await click(row("Head office"));
    const checkbox = row("East China").querySelector<HTMLElement>('[role="checkbox"]');
    if (!checkbox) {
      throw new Error("Expected the checkbox");
    }
    await click(checkbox);
    expect(change).toHaveBeenCalledExactlyOnceWith(["east"]);
    expect(searchInput()).not.toBeNull();
    expect(tagTexts()).toStrictEqual(["East China"]);
  });

  it("folds tags after three into +n and removes values with the cascade", async () => {
    const change = vi.fn<(value: string[]) => void>();
    await mount(<Multiple initial={EAST_BRANCH} onChange={change} />);
    expect(tagTexts()).toStrictEqual(["East China", "Shanghai store", "Pudong branch"]);
    const more = button("2 more selected", box());
    expect(more.textContent).toBe("+2");
    await click(more);
    const list = document.querySelector('[data-slot="popover-content"] ul');
    expect(
      Array.from(list?.querySelectorAll("li") ?? []).map((item) => item.textContent),
    ).toStrictEqual(["Jing'an branch", "Suzhou store"]);
    // Unchecking Suzhou leaves East China incomplete, so the value folds nothing more.
    await click(button("Remove Suzhou store", list ?? document));
    expect(change).toHaveBeenLastCalledWith(["shanghai", "pudong", "jingan"]);
    expect(document.activeElement).toBe(trigger());
    // A tag's × unchecks its node: Shanghai store takes its branch.
    await click(button("Remove Shanghai store", box()));
    expect(change).toHaveBeenLastCalledWith([]);
    expect(tags()).toHaveLength(0);
    expect(document.activeElement).toBe(trigger());
  });

  it("moves between tags with the arrow keys and removes them by key", async () => {
    const change = vi.fn<(value: string[]) => void>();
    await mount(<Multiple initial={["pudong", "hangzhou", "suzhou"]} onChange={change} />);
    await act(async () => trigger().focus());
    await press("ArrowLeft");
    expect(document.activeElement).toBe(tags()[2]);
    await press("ArrowLeft");
    expect(document.activeElement).toBe(tags()[1]);
    await press("Delete");
    expect(change).toHaveBeenLastCalledWith(["pudong", "suzhou"]);
    expect(document.activeElement).toBe(tags()[1]);
    await press("ArrowRight");
    expect(document.activeElement).toBe(trigger());
    await press("Backspace");
    expect(change).toHaveBeenLastCalledWith(["pudong"]);
    await click(button("Clear Units", box()));
    expect(change).toHaveBeenLastCalledWith([]);
  });

  it("disables opening, Clear and removal, and keeps +n closed", async () => {
    await mount(<Multiple initial={EAST_BRANCH} disabled />);
    expect(trigger().disabled).toBe(true);
    expect(box().querySelector("[data-tree-select-clear]")).toBeNull();
    expect(box().querySelector('[data-slot="tree-select-tag-remove"]')).toBeNull();
    const more = button("2 more selected", box());
    expect(more.disabled).toBe(true);
    await click(trigger());
    expect(searchInput()).toBeNull();
  });
});

describe("read-only", () => {
  it("shows the path or tags with an inspect-only +n and no popup", async () => {
    await mount(<Single initial="pudong" readOnly />);
    expect(document.querySelector(".tenon-tree-select")).toBeNull();
    // Read-only text wraps, so the path is plain text.
    expect(document.body.textContent).toBe(
      "Head office / East China / Shanghai store / Pudong branch",
    );
    await act(async () => root?.unmount());
    await mount(<Multiple initial={EAST_BRANCH} readOnly />);
    const more = button("2 more selected");
    await click(more);
    const list = document.querySelector('[data-slot="popover-content"] ul');
    expect(list?.textContent).toBe("Jing'an branchSuzhou store");
    expect(list?.querySelectorAll("button")).toHaveLength(0);
    expect(document.querySelectorAll('[data-slot="tree-select-tag-remove"]')).toHaveLength(0);
  });
});

describe("valueLabels", () => {
  const LABELS = { guangzhou: "South China / Guangzhou store" };

  it("shows an unloaded value's label, then its own path once its node loads", async () => {
    const read = Promise.withResolvers<Unit[]>();
    await mount(
      <Single initial="guangzhou" valueLabels={LABELS} loadChildren={() => read.promise} />,
    );
    expect(box().textContent).toBe("South China / Guangzhou store");
    expect(accessibleName(trigger())).toBe("Unit South China / Guangzhou store");
    await open();
    await click(chevron("Head office"));
    await click(chevron("South China"));
    await act(async () => read.resolve(SOUTH_UNITS));
    expect(box().textContent).toBe("Head office / South China\u00a0/\u00a0Guangzhou store");
  });

  it("shows an unloaded key as itself without a label", async () => {
    await mount(<Single initial="guangzhou" />);
    expect(box().textContent).toBe("guangzhou");
  });

  it("labels unloaded tags, the +n list and their remove buttons", async () => {
    await mount(
      <Multiple
        initial={["pudong", "jingan", "suzhou", "guangzhou"]}
        strategy="child"
        valueLabels={LABELS}
      />,
    );
    expect(tagTexts()).toStrictEqual(["Pudong branch", "Jing'an branch", "Suzhou store"]);
    await click(button("1 more selected", box()));
    const list = document.querySelector('[data-slot="popover-content"] ul');
    expect(list?.textContent).toBe("South China / Guangzhou store");
    expect(button("Remove South China / Guangzhou store", list ?? document)).toBeDefined();
    await act(async () => root?.unmount());
    await mount(<Multiple initial={["guangzhou", "pudong"]} valueLabels={LABELS} />);
    expect(tagTexts()).toStrictEqual(["South China / Guangzhou store", "Pudong branch"]);
    expect(tags()[0]?.getAttribute("title")).toBe("South China / Guangzhou store");
  });

  it("shows the label in read-only display", async () => {
    await mount(<Single initial="guangzhou" valueLabels={LABELS} readOnly />);
    expect(document.body.textContent).toBe("South China / Guangzhou store");
    await act(async () => root?.unmount());
    await mount(<Multiple initial={["guangzhou"]} valueLabels={LABELS} readOnly />);
    expect(document.body.textContent).toBe("South China / Guangzhou store");
  });
});

describe("controlled open", () => {
  let setCallerOpen: (open: boolean) => void = () => undefined;
  // The caller owns the popup state and applies the field's requests through onOpenChange.
  function Controlled({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
    const [isOpen, setIsOpen] = useState(false);
    const [value, setValue] = useState<string | null>("pudong");
    useEffect(() => {
      setCallerOpen = setIsOpen;
    }, []);
    return (
      <TenonTreeSelect
        treeData={UNITS}
        aria-label="Unit"
        value={value}
        onValueChange={setValue}
        open={isOpen}
        onOpenChange={(next) => {
          onOpenChange(next);
          setIsOpen(next);
        }}
      />
    );
  }

  it("reports its open request and keeps a caller-closed popup closed", async () => {
    const change = vi.fn<(open: boolean) => void>();
    await mount(
      <TenonTreeSelect
        treeData={UNITS}
        aria-label="Unit"
        value={null}
        onValueChange={() => undefined}
        open={false}
        onOpenChange={change}
      />,
    );
    await click(trigger());
    expect(change).toHaveBeenCalledExactlyOnceWith(true);
    expect(searchInput()).toBeNull();
  });

  it("applies the caller's open and close, expanding the selection and clearing the search", async () => {
    const change = vi.fn<(open: boolean) => void>();
    await mount(<Controlled onOpenChange={change} />);
    await open();
    expect(change).toHaveBeenCalledExactlyOnceWith(true);
    expect(row("Pudong branch").getAttribute("aria-level")).toBe("4");
    const search = searchInput();
    if (!search) {
      throw new Error("Expected the search");
    }
    await type(search, "Suzhou");
    await act(async () => setCallerOpen(false));
    expect(searchInput()).toBeNull();
    await act(async () => setCallerOpen(true));
    expect(searchInput()?.value).toBe("");
    expect(change).toHaveBeenCalledOnce();
  });
});
