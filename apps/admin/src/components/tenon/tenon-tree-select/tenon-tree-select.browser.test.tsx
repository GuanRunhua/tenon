import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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

async function mount(children: ReactNode) {
  const i18n = createI18n();
  await i18n.changeLanguage("en");
  return render(<I18nextProvider i18n={i18n}>{children}</I18nextProvider>);
}

// The trigger covers the field's box; its name is the field's label, then its value.
const unit = page.getByRole("button", { name: /^Unit(?!s)/ });
const units = page.getByRole("button", { name: /^Units/ });
const search = page.getByRole("searchbox", { name: "Search", exact: true });
// The box the trigger covers draws the field and holds its value; it has no role. Its text is read
// raw: the matchers fold the path's non-breaking separators into spaces.
function box(trigger: Locator = unit) {
  return page.elementLocator(trigger.element().parentElement ?? document.body);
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
// The chevron is hidden from the accessibility tree, so no locator reaches it.
function chevron(name: string) {
  const element = row(name).element().querySelector("[data-tree-toggle]");
  if (!element) {
    throw new Error(`Expected the chevron of ${name}`);
  }
  return page.elementLocator(element);
}
// The field's tags; an open popup hides the field from the accessibility tree.
function tags() {
  return box(units).getByRole("listitem", { includeHidden: true });
}
function tagTexts() {
  return tags()
    .elements()
    .map((tag) => tag.textContent);
}
function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
// The +n popup's list of folded values.
const overflow = page.getByRole("dialog").getByRole("list");
// Base UI moves focus into the opening popup, onto its search input.
async function open(trigger: Locator = unit) {
  await userEvent.click(trigger);
  await expect.element(search).toHaveFocus();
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
    await expect
      .poll(() => box().element().textContent)
      .toBe("Head office / East China / Shanghai store\u00a0/\u00a0Pudong branch");
    // Chromium adds a space on either side of the last separator's own box.
    await expect
      .element(unit)
      .toHaveAccessibleName(
        "Unit Head office / East China / Shanghai store \u00a0/\u00a0 Pudong branch",
      );
    await open();
    // Opening expands the path to the selected node.
    await expect.element(row("Pudong branch")).toHaveAttribute("aria-level", "4");
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(row("Pudong branch")).toHaveFocus();
    await expect.element(row("Pudong branch")).toHaveAttribute("data-focused");
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(row("Jing'an branch")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(change).toHaveBeenCalledExactlyOnceWith("jingan");
    await expect.element(search).not.toBeInTheDocument();
    await expect.element(unit).toHaveFocus();
    await expect.element(box()).toMatchTextContent("Jing'an branch");
  });

  it("returns to the search from the first row and closes on Escape without a change", async () => {
    const change = vi.fn<(value: string | null) => void>();
    await mount(<Single initial="pudong" onChange={change} />);
    await open();
    await userEvent.fill(search, "suzhou");
    await expect.poll(rowNames).toStrictEqual(["Head office", "East China", "Suzhou store"]);
    // Enter with a search moves to the first match.
    await userEvent.keyboard("{Enter}");
    await expect.element(row("Suzhou store")).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    await expect.element(row("Head office")).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    await expect.element(search).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(search).not.toBeInTheDocument();
    await expect.element(unit).toHaveFocus();
    expect(change).not.toHaveBeenCalled();
  });

  it("shows the compact empty state, whose Clear search refocuses the search", async () => {
    await mount(<Single />);
    await open();
    await userEvent.fill(search, "xyz");
    await expect.element(page.getByText("No matching items", { exact: true })).toBeInTheDocument();
    // The empty state has no role; `data-size` selects the primitive's compact recipe.
    const empty = document.querySelector('[data-slot="empty"]');
    expect(empty?.getAttribute("data-size")).toBe("compact");
    // The search's own clear button shares the name, so the press is scoped to the empty state.
    await userEvent.click(
      page.elementLocator(empty ?? document.body).getByRole("button", { name: "Clear search" }),
    );
    await expect.element(search).toHaveValue("");
    await expect.element(search).toHaveFocus();
    await expect.poll(rowNames).toStrictEqual(["Head office"]);
  });

  it("clears to null from the field and keeps focus on the trigger", async () => {
    const change = vi.fn<(value: string | null) => void>();
    await mount(<Single initial="suzhou" onChange={change} />);
    await userEvent.click(button("Clear Unit"));
    expect(change).toHaveBeenCalledExactlyOnceWith(null);
    await expect.element(box()).toHaveTextContent("Pick a unit");
    await expect.element(unit).toHaveFocus();
    await expect.element(button("Clear Unit")).not.toBeInTheDocument();
  });

  it("shows the name alone when asked", async () => {
    await mount(<Single initial="pudong" display="name" />);
    await expect.element(box()).toHaveTextContent("Pudong branch");
  });

  it("with leafOnly, expands a parent on click and keeps the popup open", async () => {
    const change = vi.fn<(value: string | null) => void>();
    await mount(<Single leafOnly onChange={change} />);
    await open();
    await userEvent.click(row("Head office"));
    await userEvent.click(row("East China"));
    await expect.element(row("East China")).toHaveAttribute("aria-expanded", "true");
    expect(change).not.toHaveBeenCalled();
    await userEvent.click(row("Suzhou store"));
    expect(change).toHaveBeenCalledExactlyOnceWith("suzhou");
    await expect.element(search).not.toBeInTheDocument();
  });

  it("names nodes loaded in the popup in the field", async () => {
    const read = Promise.withResolvers<Unit[]>();
    await mount(<Single loadChildren={() => read.promise} />);
    await open();
    // In single mode a row click selects, so the chevrons expand.
    await userEvent.click(chevron("Head office"));
    await userEvent.click(chevron("South China"));
    read.resolve(SOUTH_UNITS);
    await userEvent.click(row("Guangzhou store"));
    await expect
      .poll(() => box().element().textContent)
      .toBe("Head office / South China\u00a0/\u00a0Guangzhou store");
  });
});

describe("multiple", () => {
  it("checks in the popup, which stays open, and shows the strategy's value as tags", async () => {
    const change = vi.fn<(value: string[]) => void>();
    await mount(<Multiple strategy="parent" onChange={change} />);
    await open(units);
    await userEvent.click(row("Head office"));
    await userEvent.click(page.getByRole("checkbox", { name: "East China", exact: true }));
    expect(change).toHaveBeenCalledExactlyOnceWith(["east"]);
    await expect.element(search).toBeInTheDocument();
    await expect.poll(tagTexts).toStrictEqual(["East China"]);
  });

  it("folds tags after three into +n and removes values with the cascade", async () => {
    const change = vi.fn<(value: string[]) => void>();
    await mount(<Multiple initial={EAST_BRANCH} onChange={change} />);
    expect(tagTexts()).toStrictEqual(["East China", "Shanghai store", "Pudong branch"]);
    const more = button("2 more selected");
    await expect.element(more).toHaveTextContent("+2");
    await userEvent.click(more);
    await expect.element(overflow).toBeInTheDocument();
    expect(
      overflow
        .getByRole("listitem")
        .elements()
        .map((item) => item.textContent),
    ).toStrictEqual(["Jing'an branch", "Suzhou store"]);
    // Unchecking Suzhou leaves East China incomplete, so the value folds nothing more.
    await userEvent.click(overflow.getByRole("button", { name: "Remove Suzhou store" }));
    expect(change).toHaveBeenLastCalledWith(["shanghai", "pudong", "jingan"]);
    await expect.element(units).toHaveFocus();
    // A tag's × unchecks its node: Shanghai store takes its branch.
    await userEvent.click(button("Remove Shanghai store"));
    expect(change).toHaveBeenLastCalledWith([]);
    await expect.poll(() => tags().elements()).toHaveLength(0);
    await expect.element(units).toHaveFocus();
  });

  it("moves between tags with the arrow keys and removes them by key", async () => {
    const change = vi.fn<(value: string[]) => void>();
    await mount(<Multiple initial={["pudong", "hangzhou", "suzhou"]} onChange={change} />);
    units.element().focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(tags().nth(2)).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(tags().nth(1)).toHaveFocus();
    await userEvent.keyboard("{Delete}");
    expect(change).toHaveBeenLastCalledWith(["pudong", "suzhou"]);
    await expect.element(tags().nth(1)).toHaveFocus();
    await expect.element(tags().nth(1)).toHaveTextContent("Suzhou store");
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(units).toHaveFocus();
    await userEvent.keyboard("{Backspace}");
    expect(change).toHaveBeenLastCalledWith(["pudong"]);
    await userEvent.click(button("Clear Units"));
    expect(change).toHaveBeenLastCalledWith([]);
  });

  it("disables opening, Clear and removal, and keeps +n closed", async () => {
    await mount(<Multiple initial={EAST_BRANCH} disabled />);
    await expect.element(units).toBeDisabled();
    await expect.element(button("Clear Units")).not.toBeInTheDocument();
    expect(page.getByRole("button", { name: /^Remove / }).elements()).toHaveLength(0);
    await expect.element(button("2 more selected")).toBeDisabled();
    // Playwright would otherwise wait for an enabled target.
    await userEvent.click(units, { force: true });
    await expect.element(search).not.toBeInTheDocument();
    await expect.element(overflow).not.toBeInTheDocument();
  });
});

describe("read-only", () => {
  it("shows the path or tags with an inspect-only +n and no popup", async () => {
    const screen = await mount(<Single initial="pudong" readOnly />);
    await expect.element(unit).not.toBeInTheDocument();
    // Read-only text wraps, so the path is plain text.
    await expect
      .element(screen.locator)
      .toHaveTextContent("Head office / East China / Shanghai store / Pudong branch");
    await screen.unmount();
    await mount(<Multiple initial={EAST_BRANCH} readOnly />);
    await expect.element(units).not.toBeInTheDocument();
    await userEvent.click(button("2 more selected"));
    await expect.element(overflow).toHaveTextContent("Jing'an branchSuzhou store");
    expect(overflow.getByRole("button").elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: /^Remove / }).elements()).toHaveLength(0);
  });
});

describe("valueLabels", () => {
  const LABELS = { guangzhou: "South China / Guangzhou store" };

  it("shows an unloaded value's label, then its own path once its node loads", async () => {
    const read = Promise.withResolvers<Unit[]>();
    await mount(
      <Single initial="guangzhou" valueLabels={LABELS} loadChildren={() => read.promise} />,
    );
    await expect.element(box()).toHaveTextContent("South China / Guangzhou store");
    await expect.element(unit).toHaveAccessibleName("Unit South China / Guangzhou store");
    await open();
    await userEvent.click(chevron("Head office"));
    await userEvent.click(chevron("South China"));
    read.resolve(SOUTH_UNITS);
    await expect
      .poll(() => box().element().textContent)
      .toBe("Head office / South China\u00a0/\u00a0Guangzhou store");
  });

  it("shows an unloaded key as itself without a label", async () => {
    await mount(<Single initial="guangzhou" />);
    await expect.element(box()).toHaveTextContent("guangzhou");
  });

  it("labels unloaded tags, the +n list and their remove buttons", async () => {
    const screen = await mount(
      <Multiple
        initial={["pudong", "jingan", "suzhou", "guangzhou"]}
        strategy="child"
        valueLabels={LABELS}
      />,
    );
    expect(tagTexts()).toStrictEqual(["Pudong branch", "Jing'an branch", "Suzhou store"]);
    await userEvent.click(button("1 more selected"));
    await expect.element(overflow).toHaveTextContent("South China / Guangzhou store");
    await expect
      .element(overflow.getByRole("button", { name: "Remove South China / Guangzhou store" }))
      .toBeInTheDocument();
    await screen.unmount();
    await mount(<Multiple initial={["guangzhou", "pudong"]} valueLabels={LABELS} />);
    expect(tagTexts()).toStrictEqual(["South China / Guangzhou store", "Pudong branch"]);
    await expect.element(tags().first()).toHaveAttribute("title", "South China / Guangzhou store");
  });

  it("shows the label in read-only display", async () => {
    const screen = await mount(<Single initial="guangzhou" valueLabels={LABELS} readOnly />);
    await expect.element(screen.locator).toHaveTextContent("South China / Guangzhou store");
    await screen.unmount();
    const next = await mount(<Multiple initial={["guangzhou"]} valueLabels={LABELS} readOnly />);
    await expect.element(next.locator).toHaveTextContent("South China / Guangzhou store");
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
    await userEvent.click(unit);
    expect(change).toHaveBeenCalledExactlyOnceWith(true);
    await expect.element(search).not.toBeInTheDocument();
    await expect.element(page.getByRole("tree")).not.toBeInTheDocument();
  });

  it("applies the caller's open and close, expanding the selection and clearing the search", async () => {
    const change = vi.fn<(open: boolean) => void>();
    await mount(<Controlled onOpenChange={change} />);
    await open();
    expect(change).toHaveBeenCalledExactlyOnceWith(true);
    await expect.element(row("Pudong branch")).toHaveAttribute("aria-level", "4");
    await userEvent.fill(search, "Suzhou");
    await expect.poll(rowNames).toStrictEqual(["Head office", "East China", "Suzhou store"]);
    setCallerOpen(false);
    await expect.element(search).not.toBeInTheDocument();
    setCallerOpen(true);
    await expect.element(search).toHaveValue("");
    expect(change).toHaveBeenCalledOnce();
  });
});
