// @vitest-environment jsdom
import { readFileSync } from "node:fs";

import { useForm } from "@tanstack/react-form";
import { act, StrictMode, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useTenonDrawerForm } from "#/components/tenon/tenon-drawer-form/hooks/use-tenon-drawer-form.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonOverlayInteractionContext } from "#/components/tenon/tenon-overlay-form/hooks/use-tenon-overlay-interaction.ts";
import type { TenonOverlayInteraction } from "#/components/tenon/tenon-overlay-form/types/tenon-overlay-form.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonDialogForm } from "./hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "./tenon-dialog-form.tsx";

type Model = { name: string; note: string };
const DEFAULTS: Model = { name: "Sam", note: "" };
const endings = vi.fn<() => void>();
const returnFocus = vi.fn<() => HTMLElement | null>(() =>
  document.querySelector<HTMLElement>("#opener"),
);
let root: ReturnType<typeof createRoot> | undefined;

// Stands in for the route-level opener; a retired interaction is one the opener has retired.
function Interaction({
  children,
  isRetired = false,
}: {
  children: ReactNode;
  isRetired?: boolean;
}) {
  const [open, setOpen] = useState(true);
  const interaction = useMemo<TenonOverlayInteraction>(
    () => ({
      open,
      acceptClose: () => {
        endings();
        setOpen(false);
      },
      exitComplete: () => undefined,
      isRetired: () => isRetired,
    }),
    [open, isRetired],
  );
  return (
    <TenonOverlayInteractionContext.Provider value={interaction}>
      {children}
    </TenonOverlayInteractionContext.Provider>
  );
}

function Editor({ showReset = false }: { showReset?: boolean }) {
  const form = useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => false });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm
      form={form}
      title="Edit item"
      description="Change the item."
      showReset={showReset}
      finalFocus={returnFocus}
    >
      <TenonFormInput name="name" label="Name" />
    </TenonDialogForm>
  );
}

// A new page that takes focus as it mounts, as a route change does.
function NewPage() {
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => field.current?.focus(), []);
  return <input ref={field} name="page" aria-label="Page search" />;
}

// The opener stays connected, so an unguarded return target would be reachable.
function Host({ phase, isRetired }: { phase: "overlay" | "page"; isRetired?: boolean }) {
  return (
    <>
      <button type="button" id="opener">
        Open
      </button>
      {phase === "overlay" ? (
        <Interaction isRetired={isRetired}>
          <Editor />
        </Interaction>
      ) : (
        <NewPage />
      )}
    </>
  );
}

// Only a dialog form fits; a drawer form and a plain native form fail by type and at runtime.
function Mismatched({ source }: { source: "drawer" | "plain" }) {
  const drawer = useTenonDrawerForm({ defaultValues: DEFAULTS, onSubmit: () => undefined });
  const plain = useForm({ defaultValues: DEFAULTS });
  return source === "drawer" ? (
    // @ts-expect-error N1 a drawer form never fits TenonDialogForm
    <TenonDialogForm form={drawer} title="Edit item" readOnly>
      {null}
    </TenonDialogForm>
  ) : (
    // @ts-expect-error N2 a plain native form fits no overlay
    <TenonDialogForm form={plain} title="Edit item" readOnly>
      {null}
    </TenonDialogForm>
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  endings.mockReset();
  returnFocus.mockClear();
  vi.unstubAllGlobals();
});

async function mount(element: ReactNode, i18n = createI18n()) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () =>
    root?.render(
      <StrictMode>
        <I18nextProvider i18n={i18n}>{element}</I18nextProvider>
      </StrictMode>,
    ),
  );
}
function popup() {
  const element = document.querySelector<HTMLElement>("[role=dialog]");
  if (!element) {
    throw new Error("Missing dialog");
  }
  return element;
}
function button(label: string) {
  const target = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
  if (!target) {
    throw new Error(`Missing button ${label}`);
  }
  return target;
}
function field(name: string) {
  return document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
}

it("keeps the header and actions outside the scrolling body of a centered 480px dialog", async () => {
  await mount(
    <Interaction>
      <Editor showReset />
    </Interaction>,
  );
  const dialog = popup();
  expect(dialog.dataset.slot).toBe("dialog-content");
  expect(dialog.className).toContain("max-w-120");
  const title = dialog.querySelector("h2");
  expect(title?.textContent).toBe("Edit item");
  expect(dialog.getAttribute("aria-labelledby")).toBe(title?.id);
  // The Dialog's own header, body and footer slots, which the appearance recipes style.
  const header = dialog.querySelector('[data-slot="dialog-header"]');
  expect(header?.contains(title ?? null)).toBe(true);
  const body = dialog.querySelector("form")?.parentElement;
  expect(body?.dataset.slot).toBe("dialog-body");
  expect(body?.className).toContain("overflow-y-auto");
  expect(body?.contains(title ?? null)).toBe(false);
  const footer = dialog.querySelector('[data-slot="dialog-footer"]');
  expect(footer?.parentElement).toBe(dialog);
  expect(body?.contains(footer)).toBe(false);
  // Phones stack the actions with the primary first; desktop keeps Reset at the start.
  expect(footer?.className).toContain("flex-col-reverse");
  expect([...(footer?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "Reset",
    "Cancel",
    "Save",
  ]);
  expect(dialog.lastElementChild?.getAttribute("aria-label")).toBe("Close");
  // The primitive's default initial focus reaches the first field before the close button.
  await vi.waitFor(() => expect(document.activeElement).toBe(field("name")));
});

// The body-padding recipe pads the explicit body once and leaves the Tenon form's own parts alone.
it.each([
  ["section", ["dialog-body"]],
  ["default", []],
])("pads only the business body with body padding %s", async (padding, expected) => {
  const css = readFileSync("src/styles/appearance.css", "utf8");
  const selector = /(:root\[data-dialog-body-padding="section"\][^{]+)\{/.exec(css)?.[1]?.trim();
  if (!selector) {
    throw new Error("Missing the body-padding recipe");
  }
  await mount(
    <Interaction>
      <Editor />
    </Interaction>,
  );
  document.documentElement.dataset.dialogBodyPadding = padding;
  try {
    const padded = [...document.querySelectorAll<HTMLElement>(selector)].map(
      (element) => element.dataset.slot,
    );
    expect(padded).toStrictEqual(expected);
    expect(popup().querySelector("form > div")).not.toBeNull();
  } finally {
    delete document.documentElement.dataset.dialogBodyPadding;
  }
});

// Sticky content offsets by the body's top padding, so the preset that changes the padding also
// sets the property the body pads its top with.
it("pads the body's top through the property the body-padding preset sets", async () => {
  const css = readFileSync("src/styles/appearance.css", "utf8");
  const declarations = /:root\[data-dialog-body-padding="section"\][^{]+\{([^}]+)\}/.exec(css)?.[1];
  expect(declarations).toContain("--dialog-body-padding-top: 1.5rem;");
  expect(declarations).toContain("padding: 1.5rem;");
  await mount(
    <Interaction>
      <Editor />
    </Interaction>,
  );
  const body = popup().querySelector<HTMLElement>('[data-slot="dialog-body"]');
  expect(body?.className.split(" ")).toEqual(
    expect.arrayContaining([
      "pt-(--dialog-body-padding-top)",
      "[--dialog-body-padding-top:--spacing(5)]",
    ]),
  );
});

it("localizes the close button and default actions", async () => {
  const i18n = createI18n();
  await i18n.changeLanguage("zh-CN");
  await mount(
    <Interaction>
      <Editor showReset />
    </Interaction>,
    i18n,
  );
  expect(button("关闭")).toBeDefined();
  expect(button("取消")).toBeDefined();
  expect(button("保存")).toBeDefined();
  expect(button("重置")).toBeDefined();
});

it("returns focus through the business resolver after a normal close", async () => {
  await mount(<Host phase="overlay" />);
  await vi.waitFor(() => expect(document.activeElement).toBe(field("name")));
  await act(async () => button("Cancel").click());
  expect(endings).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  expect(returnFocus).toHaveBeenCalled();
  await vi.waitFor(() => expect(document.activeElement?.id).toBe("opener"));
});

it("never reclaims focus from the new page after an interrupted interaction", async () => {
  await mount(<Host phase="overlay" />);
  await vi.waitFor(() => expect(document.activeElement).toBe(field("name")));
  await mount(<Host phase="page" />);
  await act(async () => {
    await Promise.resolve();
  });
  expect(returnFocus).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(field("page"));
});

it("never applies the business return focus once the opener retired the interaction", async () => {
  await mount(<Host phase="overlay" isRetired />);
  await act(async () => button("Cancel").click());
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  await act(async () => {
    await Promise.resolve();
  });
  expect(returnFocus).not.toHaveBeenCalled();
  expect(document.activeElement?.id).not.toBe("opener");
});

it.each(["drawer", "plain"] as const)(
  "rejects a %s form as a configuration error",
  async (source) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      mount(
        <Interaction>
          <Mismatched source={source} />
        </Interaction>,
      ),
    ).rejects.toThrow("TenonDialogForm requires a form from useTenonDialogForm");
  },
);
