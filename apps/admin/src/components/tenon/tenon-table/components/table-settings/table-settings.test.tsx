// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import type { TENON_TABLE_FEATURES } from "../../constants/tenon-table.constants.ts";
import { useTableSettings } from "../../hooks/use-table-settings.ts";
import type { TenonTableSettings } from "../../types/tenon-table.types.ts";
import { TableSettings } from "./table-settings.tsx";

type SettingsRow = { id: string; name: string; email: string; status: string };
type SettingsColumns = readonly ColumnDef<typeof TENON_TABLE_FEATURES, SettingsRow>[];
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, SettingsRow>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { header: "Name", enableHiding: false, size: 280, meta: { grow: 0.5 } }),
  HELPER.accessor("email", { header: "Email", size: 280 }),
  HELPER.accessor("status", {
    header: "Status",
    enablePinning: false,
    meta: { defaultHidden: true },
  }),
  HELPER.display({
    id: "actions",
    header: () => "Opaque renderer",
    size: 96,
    minSize: 96,
    maxSize: 96,
    enableHiding: false,
    enableResizing: false,
    meta: { label: "Actions", defaultPin: "end" },
  }),
]);
let root: Root | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(min-width: 640px)" || query === "(min-width: 768px)",
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  localStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real ambient account, settings owner, primitives and strict Motion boundary exercise the saved editor.
async function mount({
  controlled = false,
  initial = null,
  enableColumnResizing = true,
  isCapped = false,
}: {
  controlled?: boolean;
  initial?: TenonTableSettings | null;
  enableColumnResizing?: boolean;
  isCapped?: boolean;
} = {}) {
  const changed = vi.fn<(next: TenonTableSettings | null) => void>();
  let current: ReturnType<typeof useTableSettings> | undefined;
  let updateColumns = (_next: SettingsColumns) => {};
  function View() {
    const [columns, setColumns] = useState<SettingsColumns>(COLUMNS);
    const [value, setValue] = useState(initial);
    const settings = useTableSettings(
      columns,
      controlled
        ? {
            value,
            onChange: (next) => {
              changed(next);
              setValue(next);
            },
          }
        : { persistenceKey: "settings-dialog", onChange: changed },
    );
    useEffect(() => {
      current = settings;
      updateColumns = setColumns;
    }, [settings]);
    return (
      <TableSettings
        columns={columns}
        settings={settings}
        isCapped={isCapped}
        enableColumnResizing={enableColumnResizing}
      />
    );
  }
  const router = createRouter({
    routeTree: createRootRoute({
      beforeLoad: () => ({ me: { id: "settings-owner" } }),
      component: View,
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <LazyMotion features={domMax} strict>
          <MotionConfig reducedMotion="user">
            <RouterProvider router={router} />
          </MotionConfig>
        </LazyMotion>
      </I18nextProvider>,
    ),
  );
  await click("Settings");
  return {
    changed,
    updateColumns,
    result: () => {
      if (!current) {
        throw new Error("Expected settings owner");
      }
      return current;
    },
  };
}

// Require each intended action; absent controls must fail instead of silently skipping interaction.
function button(text: string) {
  const control = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.getAttribute("aria-label") === text || element.textContent === text,
  );
  if (!control) {
    throw new Error(`Expected ${text}`);
  }
  return control;
}
async function click(text: string) {
  const control =
    [...document.querySelectorAll<HTMLElement>("button")].find(
      (element) => controlName(element) === text || element.textContent === text,
    ) ??
    [...document.querySelectorAll<HTMLElement>('[role="checkbox"]')].find(
      (element) => controlName(element) === text,
    );
  if (!control) {
    throw new Error(`Expected ${text}`);
  }
  await act(async () => control.click());
}
// Explicit label references include the selected column's visible context without duplicate wrapper text.
function controlName(element: Element) {
  const labels = element.getAttribute("aria-labelledby");
  return labels
    ? labels
        .split(" ")
        .map((id) => {
          const label = document.getElementById(id)?.cloneNode(true);
          if (!(label instanceof HTMLElement)) {
            return "";
          }
          // Accessible names exclude decorative Form marks/colons and other aria-hidden content.
          label.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove());
          return label.textContent ?? "";
        })
        .join(" ")
    : element.getAttribute("aria-label");
}
async function toggle(id: string) {
  const checkbox = document.querySelector<HTMLElement>(
    `[data-column-id="${id}"] [role="checkbox"]`,
  );
  if (!checkbox) {
    throw new Error(`Expected ${id} checkbox`);
  }
  await act(async () => checkbox.click());
}
async function input(label: string, value: string) {
  const control = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!control) {
    throw new Error(`Expected ${label}`);
  }
  await act(async () => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    descriptor?.set?.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function waitFor(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    assertion();
  });
}
async function selectMenu(id: string, text: string) {
  const names: Record<string, string> = { email: "Email", name: "Name", actions: "Actions" };
  await click(`Settings for ${names[id] ?? id}`);
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (element) => element.textContent === text,
  );
  if (!item) {
    throw new Error(`Expected ${text}`);
  }
  await act(async () => item.click());
  await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
}

it("starts unchanged, edits a local draft and saves all preferences in one owner/storage write", async () => {
  const fixture = await mount();
  const write = vi.spyOn(Storage.prototype, "setItem");
  expect(button("Save").disabled).toBe(true);
  await toggle("email");
  await click("Compact");
  await input("Name base width", "330.5");
  expect(fixture.result().value.hidden).toStrictEqual(["status"]);
  expect(fixture.result().density).toBe("standard");
  expect(fixture.changed).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  await click("Save");
  expect(fixture.changed).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledOnce();
  expect(fixture.result().value).toMatchObject({
    hidden: ["email", "status"],
    density: "compact",
    sizes: { name: 330.5 },
    resized: ["name"],
  });
  await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  expect(document.activeElement).toBe(button("Settings"));
});

it("describes the draft density and restores the committed explanation after Cancel", async () => {
  const fixture = await mount();
  const write = vi.spyOn(Storage.prototype, "setItem");
  const group = button("Standard").closest("fieldset");
  const description = group?.querySelector("p");
  expect(description?.textContent).toBe("Default vertical spacing");
  expect(group?.getAttribute("aria-describedby")).toBe(description?.id);
  await click("Compact");
  expect(description?.textContent).toBe("Less vertical spacing");
  await click("Comfortable");
  expect(description?.textContent).toBe("More vertical spacing");
  expect(fixture.result().density).toBe("standard");
  expect(fixture.changed).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  await click("Cancel");
  await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  await click("Settings");
  expect(button("Standard").closest("fieldset")?.querySelector("p")?.textContent).toBe(
    "Default vertical spacing",
  );
  expect(button("Save").disabled).toBe(true);
});

it.each([390, 639.5, 640, 1440])(
  "hands column selection to details only on narrow screens and preserves the draft (width=%s)",
  async (viewportWidth) => {
    const isNarrow = viewportWidth < 640;
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches:
        (viewportWidth >= 640 && query === "(min-width: 640px)") ||
        (viewportWidth >= 768 && query === "(min-width: 768px)"),
      addEventListener() {},
      removeEventListener() {},
    }));
    const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    const scroll = vi.fn<HTMLElement["scrollIntoView"]>();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scroll,
    });
    try {
      const fixture = await mount();
      const write = vi.spyOn(Storage.prototype, "setItem");
      const email = button("Email");
      await act(async () => {
        email.focus();
        email.click();
      });
      expect(document.querySelector('aside[aria-label="Settings for Email"]')).not.toBeNull();
      expect(document.activeElement).toBe(isNarrow ? button("Columns") : email);
      expect(scroll.mock.calls).toStrictEqual(
        isNarrow ? [[{ block: "start", behavior: "instant" }]] : [],
      );
      await input("Email base width", "320");
      if (isNarrow) {
        await click("Columns");
      }
      expect(document.activeElement).toBe(email);
      expect(scroll.mock.lastCall).toStrictEqual(
        isNarrow ? [{ block: "nearest", behavior: "instant" }] : undefined,
      );
      await act(async () => email.click());
      expect(document.activeElement).toBe(isNarrow ? button("Columns") : email);
      expect(
        document.querySelector<HTMLInputElement>('input[aria-label="Email base width"]')?.value,
      ).toBe("320");
      if (isNarrow) {
        await selectMenu("email", "Move up");
        await click("Columns");
      }
      expect(document.activeElement).toBe(isNarrow ? email : button("Email"));
      if (isNarrow) {
        await selectMenu("email", "Pin left");
        await click("Columns");
      }
      expect(email.isConnected).toBe(!isNarrow);
      expect(document.activeElement).toBe(button("Email"));
      expect(fixture.result().value.sizes.email).toBe(280);
      expect(fixture.changed).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
      await click("Save");
      expect(fixture.changed).toHaveBeenCalledOnce();
      expect(write).toHaveBeenCalledOnce();
      expect(fixture.result().value.sizes.email).toBe(320);
    } finally {
      if (originalScroll) {
        Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScroll);
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
      }
    }
  },
);

it.each(["Cancel", "Close", "Escape", "Backdrop"])(
  "discards draft on %s and reopens committed values",
  async (exit) => {
    const fixture = await mount();
    await toggle("email");
    await click("Comfortable");
    if (exit === "Escape") {
      await act(async () =>
        document
          .querySelector('[role="dialog"]')
          ?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
          ),
      );
    } else if (exit === "Backdrop") {
      const backdrop = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
      await act(async () => {
        backdrop?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
        backdrop?.click();
      });
    } else {
      await click(exit);
    }
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(fixture.changed).not.toHaveBeenCalled();
    await click("Settings");
    expect(button("Save").disabled).toBe(true);
    expect(
      document
        .querySelector('[data-column-id="email"] [role="checkbox"]')
        ?.getAttribute("aria-checked"),
    ).toBe("true");
  },
);

it("resets every draft preference and preserves controlled absent ids through one Save", async () => {
  const fixture = await mount({
    controlled: true,
    initial: {
      order: ["email", "name", "status", "actions", "absent"],
      hidden: ["email", "absent"],
      density: "comfortable",
      enableColumnResizing: false,
      sizes: { name: 350, absent: 111 },
      grow: { name: 3, absent: 7 },
      resized: ["name", "absent"],
    },
  });
  await click("Reset to default");
  expect(fixture.changed).not.toHaveBeenCalled();
  expect(fixture.result().density).toBe("comfortable");
  await click("Save");
  expect(fixture.changed).toHaveBeenCalledOnce();
  expect(fixture.result().value).toMatchObject({
    density: "standard",
    enableColumnResizing: true,
    sizes: { name: 280 },
    grow: { name: 0.5 },
    resized: [],
  });
  expect(fixture.changed.mock.calls[0]?.[0]).toMatchObject({
    sizes: { absent: 111 },
    grow: { absent: 7 },
    resized: ["absent"],
  });
  expect(localStorage.length).toBe(0);
});

it("keeps always-visible columns sortable by keyboard and menu, with independent checkbox naming", async () => {
  const fixture = await mount();
  const checkbox = document.querySelector('[data-column-id="name"] [role="checkbox"]');
  expect(checkbox?.getAttribute("aria-disabled")).toBe("true");
  const labelId = checkbox?.getAttribute("aria-labelledby");
  expect(labelId ? document.getElementById(labelId)?.textContent : null).toBe("Name");
  const grip = button("Reorder Name");
  expect(grip.disabled).toBe(false);
  await act(async () => {
    grip.focus();
    grip.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
  });
  expect(document.activeElement).toBe(grip);
  expect(fixture.changed).not.toHaveBeenCalled();
  await selectMenu("name", "Move down");
  await click("Save");
  expect(fixture.result().value.order).toStrictEqual(["email", "status", "name", "actions"]);
});

it("honors resize bounds/flags and validates fractional positive growth without imposing an arbitrary cap", async () => {
  const fixture = await mount({ enableColumnResizing: false });
  expect(
    [...document.querySelectorAll('[role="checkbox"]')]
      .find((element) => controlName(element) === "Allow header resizing")
      ?.getAttribute("aria-disabled"),
  ).toBe("true");
  await click("Actions");
  expect(
    document.querySelector<HTMLInputElement>('input[aria-label="Actions base width"]')?.disabled,
  ).toBe(true);
  expect(button("Reorder Actions").disabled).toBe(false);
  await click("Name");
  await input("Name base width", "900");
  expect(button("Save").disabled).toBe(true);
  await input("Name base width", "280.5");
  await click("Name Auto-fill remaining space");
  await input("Name growth weight", "0.25");
  expect(button("Save").disabled).toBe(false);
  await input("Name growth weight", "0");
  expect(button("Save").disabled).toBe(true);
  await input("Name growth weight", "12.5");
  await click("Save");
  expect(fixture.result().value.grow.name).toBe(12.5);
  expect(fixture.result().value.resized).not.toContain("name");
});

it("names global resizing and selected-column growth once through explicit visible labels", async () => {
  await mount();
  for (const name of ["Allow header resizing", "Name Auto-fill remaining space"]) {
    const control = [...document.querySelectorAll('[role="checkbox"]')].find(
      (element) => controlName(element) === name,
    );
    expect(control).toBeDefined();
    expect(control?.getAttribute("aria-label")).toBeNull();
    expect(control?.getAttribute("aria-labelledby")).toBeTruthy();
  }
});

it("restores focus to the replacement column grip after pinning and unpinning across sections", async () => {
  const fixture = await mount();
  // An empty group shows the compact empty state until a column is pinned into it.
  const emptyGroups = () =>
    [...document.querySelectorAll('[role="dialog"] [data-slot="empty"]')].map((empty) => [
      empty.getAttribute("data-size"),
      empty.textContent,
    ]);
  expect(emptyGroups()).toStrictEqual([["compact", "No columns in this group."]]);
  const pin = button("Pin Email left");
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    pin.focus();
  });
  await waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe(
      pin.getAttribute("aria-label"),
    ),
  );
  await act(async () => {
    pin.focus();
    pin.click();
  });
  expect(document.activeElement).toBe(button("Reorder Email"));
  expect(emptyGroups()).toStrictEqual([]);
  const unpin = button("Unpin Email");
  await act(async () => unpin.focus());
  await waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe(
      unpin.getAttribute("aria-label"),
    ),
  );
  await act(async () => {
    unpin.focus();
    unpin.click();
  });
  expect(document.activeElement).toBe(button("Reorder Email"));
  expect(fixture.changed).not.toHaveBeenCalled();
});

it("moves Primary selection between rows, density and pin choices without applying the draft", async () => {
  const fixture = await mount();
  const name = document.querySelector('[data-column-id="name"]');
  const email = document.querySelector('[data-column-id="email"]');
  expect(name?.classList.contains("bg-(--brand-soft)")).toBe(true);
  expect(email?.classList.contains("bg-(--brand-soft)")).toBe(false);
  await click("Email");
  expect(name?.classList.contains("bg-(--brand-soft)")).toBe(false);
  expect(email?.classList.contains("bg-(--brand-soft)")).toBe(true);
  await click("Compact");
  expect(button("Compact").getAttribute("aria-pressed")).toBe("true");
  expect(button("Compact").classList.contains("aria-pressed:text-primary")).toBe(true);
  expect(button("Standard").getAttribute("aria-pressed")).toBe("false");
  await click("Pin Email left");
  expect(button("Unpin Email").getAttribute("aria-pressed")).toBe("true");
  expect(button("Unpin Email").classList.contains("aria-pressed:bg-(--brand-soft)")).toBe(false);
  expect(button("Unpin Email").querySelector("svg")?.classList.contains("text-primary")).toBe(true);
  await click("Unpin Email");
  expect(button("Pin Email left").getAttribute("aria-pressed")).toBe("false");
  expect(button("Pin Email left").querySelector("svg")?.classList.contains("text-primary")).toBe(
    false,
  );
  expect(fixture.changed).not.toHaveBeenCalled();
});

it("rechecks changed native capabilities before saving a draft", async () => {
  const fixture = await mount();
  await toggle("email");
  await selectMenu("email", "Pin left");
  await act(async () =>
    fixture.updateColumns(
      HELPER.columns([
        HELPER.accessor("name", { header: "Name", enableHiding: false }),
        HELPER.accessor("email", { header: "Email", enableHiding: false, enablePinning: false }),
        ...COLUMNS.slice(2),
      ]),
    ),
  );
  await click("Compact");
  await click("Save");
  expect(fixture.result().value.hidden).not.toContain("email");
  expect(fixture.result().value.pinning.start).not.toContain("email");
});

it("supports pointer drag/cancel and keyboard pickup/cancel entirely in the local draft", async () => {
  const fixture = await mount();
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(44);
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return [...(this.parentElement?.children ?? [])].indexOf(this) * 44;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(
      0,
      this.hasAttribute("data-column-id") ? this.offsetTop : 0,
      400,
      this.hasAttribute("data-column-id") ? 44 : 400,
    );
  });
  const grip = button("Reorder Name");
  await act(async () =>
    grip.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 1,
        isPrimary: true,
        button: 0,
        clientY: 20,
        bubbles: true,
      }),
    ),
  );
  await act(async () =>
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 1,
        isPrimary: true,
        clientY: 75,
        bubbles: true,
      }),
    ),
  );
  const ids = () =>
    [...document.querySelectorAll('[data-column-section="center"] [data-column-id]')].map((row) =>
      row.getAttribute("data-column-id"),
    );
  expect(ids()).toStrictEqual(["email", "name", "status"]);
  expect(fixture.changed).not.toHaveBeenCalled();
  await act(async () =>
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, bubbles: true })),
  );
  expect(ids()).toStrictEqual(["name", "email", "status"]);
  expect(document.activeElement).toBe(grip);
  await act(async () =>
    grip.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true })),
  );
  await act(async () =>
    grip.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    ),
  );
  expect(ids()).toStrictEqual(["email", "name", "status"]);
  await act(async () =>
    grip.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  expect(ids()).toStrictEqual(["name", "email", "status"]);
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  expect(button("Save").disabled).toBe(true);
  await act(async () =>
    grip.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 2,
        isPrimary: true,
        button: 0,
        clientY: 20,
        bubbles: true,
      }),
    ),
  );
  await act(async () =>
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 2,
        isPrimary: true,
        clientY: 75,
        bubbles: true,
      }),
    ),
  );
  await act(async () =>
    window.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 2, isPrimary: true, clientY: 75, bubbles: true }),
    ),
  );
  await click("Save");
  expect(fixture.result().value.order).toStrictEqual(["email", "name", "status", "actions"]);
  expect(fixture.changed).toHaveBeenCalledOnce();
});

it("retains the selected column context in Base UI input names", async () => {
  await mount();
  const width = document.querySelector('input[aria-label="Name base width"]');
  const weight = document.querySelector('input[aria-label="Name growth weight"]');
  if (!width || !weight) {
    throw new Error("Expected width and growth fields");
  }
  expect(controlName(width)?.trim()).toBe("Name base width");
  expect(controlName(weight)?.trim()).toBe("Name growth weight");
});
