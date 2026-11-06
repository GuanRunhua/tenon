import { useForm } from "@tanstack/react-form";
import { StrictMode, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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

afterEach(() => {
  endings.mockReset();
  returnFocus.mockClear();
  vi.restoreAllMocks();
});

function mount(element: ReactNode, i18n = createI18n()) {
  return render(element, {
    wrapper: ({ children }) => (
      <StrictMode>
        <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
      </StrictMode>
    ),
  });
}

const dialog = page.getByRole("dialog");
const nameField = page.getByRole("textbox", { name: "Name" });
const opener = page.getByRole("button", { name: "Open", exact: true });
function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}

// A late return of focus would land after the close: wait past the dialog's 150ms exit.
function settle() {
  return new Promise((resolve) => {
    setTimeout(resolve, 300);
  });
}

it("keeps the header and actions outside the dialog body", async () => {
  await mount(
    <Interaction>
      <Editor showReset />
    </Interaction>,
  );
  await expect.element(dialog).toBeVisible();
  const popup = dialog.element();
  expect(popup.getAttribute("data-slot")).toBe("dialog-content");
  await expect.element(dialog).toHaveAccessibleName("Edit item");
  const title = dialog.getByRole("heading", { name: "Edit item" }).element();
  expect(title.tagName).toBe("H2");
  // The Dialog's own header, body and footer slots, which the appearance recipes style.
  const header = popup.querySelector('[data-slot="dialog-header"]');
  expect(header?.contains(title)).toBe(true);
  const body = popup.querySelector("form")?.parentElement;
  expect(body?.dataset.slot).toBe("dialog-body");
  expect(body?.contains(title)).toBe(false);
  const footer = popup.querySelector('[data-slot="dialog-footer"]');
  expect(footer?.parentElement).toBe(popup);
  expect(body?.contains(footer ?? null)).toBe(false);
  // Header above the body, actions under it.
  const bodyBox = body?.getBoundingClientRect();
  expect(header && bodyBox && header.getBoundingClientRect().bottom <= bodyBox.top).toBe(true);
  expect(footer && bodyBox && footer.getBoundingClientRect().top >= bodyBox.bottom).toBe(true);
  // In DOM order Reset comes first.
  expect(
    Array.from(footer?.querySelectorAll("button") ?? [], (item) => item.textContent),
  ).toStrictEqual(["Reset", "Cancel", "Save"]);
  expect(popup.lastElementChild).toBe(button("Close").element());
  // The primitive's default initial focus reaches the first field before the close button.
  await expect.element(nameField).toHaveFocus();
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
  for (const name of ["关闭", "取消", "保存", "重置"]) {
    await expect.element(button(name)).toBeVisible();
  }
});

it("returns focus through the business resolver after a normal close", async () => {
  await mount(<Host phase="overlay" />);
  await expect.element(nameField).toHaveFocus();
  await userEvent.click(button("Cancel"));
  expect(endings).toHaveBeenCalledOnce();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(returnFocus).toHaveBeenCalled();
  await expect.element(opener).toHaveFocus();
});

it("never reclaims focus from the new page after an interrupted interaction", async () => {
  const screen = await mount(<Host phase="overlay" />);
  await expect.element(nameField).toHaveFocus();
  await screen.rerender(<Host phase="page" />);
  const search = page.getByRole("textbox", { name: "Page search" });
  await expect.element(search).toHaveFocus();
  await settle();
  expect(returnFocus).not.toHaveBeenCalled();
  await expect.element(search).toHaveFocus();
});

it("never applies the business return focus once the opener retired the interaction", async () => {
  await mount(<Host phase="overlay" isRetired />);
  await expect.element(nameField).toHaveFocus();
  await userEvent.click(button("Cancel"));
  await expect.element(dialog).not.toBeInTheDocument();
  await settle();
  expect(returnFocus).not.toHaveBeenCalled();
  await expect.element(opener).not.toHaveFocus();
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
