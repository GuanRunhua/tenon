// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";

import { OverlayFormsDemo } from "./overlay-forms-demo.tsx";

const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // Simulated saves wait like requests; tests skip the wait instead of sleeping through it.
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// The stage under the signed-in layout's DialogProvider, which hosts every opened overlay.
async function mount() {
  await i18n.changeLanguage("en");
  await i18n.loadNamespaces("demo");
  const layout = createRootRoute({
    component: () => (
      <DialogProvider>
        <Outlet />
      </DialogProvider>
    ),
  });
  const router = createRouter({
    routeTree: layout.addChildren([
      createRoute({
        getParentRoute: () => layout,
        path: "/",
        component: () => <OverlayFormsDemo config={{}} />,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <StrictMode>
        <I18nextProvider i18n={i18n}>
          <QueryClientProvider client={new QueryClient()}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </I18nextProvider>
      </StrictMode>,
    ),
  );
}
// The Demo card with this title.
function section(title: string) {
  const heading = [...document.querySelectorAll("section > h2")].find(
    (item) => item.textContent === title,
  );
  const element = heading?.closest("section");
  if (!element) {
    throw new Error(`Missing section ${title}`);
  }
  return element;
}
// The open overlay; the discard prompt is an alertdialog of its own.
function popup() {
  const element = document.querySelector<HTMLElement>("[role=dialog]");
  if (!element) {
    throw new Error("Missing overlay");
  }
  return element;
}
function hasPopup() {
  return document.querySelector("[role=dialog]") !== null;
}
function prompt() {
  return document.querySelector<HTMLElement>("[role=alertdialog]");
}
function button(label: string, scope: ParentNode = document) {
  const target = [...scope.querySelectorAll("button")].find((item) => item.textContent === label);
  if (!target) {
    throw new Error(`Missing button ${label}`);
  }
  return target;
}
function field(name: string) {
  const element = popup().querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!element) {
    throw new Error(`Missing field ${name}`);
  }
  return element;
}
function footerButtons() {
  return [...popup().querySelectorAll('[data-slot="dialog-footer"] button')].map(
    (item) => item.textContent,
  );
}
async function click(element: Element | null) {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Clickable element missing");
  }
  await act(async () => element.click());
}
// The native setter, a caret at the end and a real input event, so number formatting runs too.
async function type(element: HTMLInputElement, value: string) {
  await act(async () => {
    element.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
    element.setSelectionRange(value.length, value.length);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function wait(ms: number) {
  await act(async () => vi.advanceTimersByTimeAsync(ms));
}
// The overlay is gone and its opening disposed, so the same dialog type can open again.
async function waitClosed() {
  await vi.waitFor(() => expect(hasPopup()).toBe(false));
  await wait(50);
}
async function chooseTool(label: string, option: string) {
  const toolLabel = [...document.querySelectorAll("label")].find(
    (item) => item.textContent === label,
  );
  await click(document.getElementById(toolLabel?.htmlFor ?? ""));
  await click(
    [...document.querySelectorAll("[role=option]")].find((item) => item.textContent === option) ??
      null,
  );
}
function rowNames(block: Element) {
  return [...block.querySelectorAll("tbody tr")].map(
    (row) => row.querySelector("td span")?.textContent,
  );
}
function row(block: Element, name: string) {
  const element = [...block.querySelectorAll("tbody tr")].find(
    (item) => item.querySelector("td span")?.textContent === name,
  );
  if (!element) {
    throw new Error(`Missing row ${name}`);
  }
  return element;
}

it("saves an edited record and prompts to discard only a real change", async () => {
  await mount();
  const block = section("Edit record");
  await click(button("Edit", block));
  expect(popup().querySelector("h2")?.textContent).toBe("Edit member");
  expect(field("name").value).toBe("Avery Chen");
  await type(field("name"), "Avery Stone");
  await click(button("Cancel", popup()));
  expect(prompt()?.textContent).toContain("Discard changes?");
  await click(button("Keep editing", prompt() ?? document));
  await vi.waitFor(() => expect(prompt()).toBeNull());
  // Changed back to the opening value, the dialog closes without asking.
  await type(field("name"), "Avery Chen");
  await click(button("Cancel", popup()));
  expect(prompt()).toBeNull();
  await waitClosed();
  expect(block.querySelector("[role=status]")).toBeNull();
  await click(button("Edit", block));
  await type(field("name"), "Avery Stone");
  await click(button("Save", popup()));
  expect(button("Save", popup()).getAttribute("aria-busy")).toBe("true");
  await wait(900);
  await waitClosed();
  await vi.waitFor(() =>
    expect(block.querySelector("[role=status]")?.textContent).toBe("Saved Avery Stone."),
  );
  expect(block.textContent).toContain("Editor · avery@example.com");
  expect(block.textContent).not.toContain("Avery Chen");
});

it("keeps the record dialog open on a server field error and warns about an unconfirmed save", async () => {
  await mount();
  const block = section("Edit record");
  await chooseTool("Next save result", "Email already in use");
  await click(button("Edit", block));
  await click(button("Save", popup()));
  await wait(900);
  expect(hasPopup()).toBe(true);
  expect(field("email").getAttribute("aria-invalid")).toBe("true");
  expect(popup().textContent).toContain("This email address is already in use.");
  expect(button("Save", popup()).getAttribute("aria-busy")).toBe("false");
  await click(button("Cancel", popup()));
  await waitClosed();
  await chooseTool("Next save result", "Could not confirm");
  await click(button("Edit", block));
  await click(button("Save", popup()));
  await wait(900);
  expect(popup().querySelector('[data-slot="overlay-form-message"]')?.textContent).toBe(
    "This change may already be saved. Close this dialog and check the list before saving again.",
  );
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(
      popup().querySelector('[data-slot="overlay-form-message"] p'),
    ),
  );
  expect(button("Save", popup()).getAttribute("aria-disabled")).not.toBe("true");
  await click(button("Cancel", popup()));
  await waitClosed();
  // Neither result reported a saved member to the page.
  expect(block.querySelector("[role=status]")).toBeNull();
  expect(block.textContent).toContain("Avery Chen");
});

it("opens the record read-only with Close as its only action", async () => {
  await mount();
  const block = section("Edit record");
  await click(block.querySelector("[role=checkbox]"));
  await click(button("View", block));
  expect(popup().querySelector("h2")?.textContent).toBe("Member details");
  expect(footerButtons()).toStrictEqual(["Close"]);
  expect(popup().querySelector('input[name="name"]')).toBeNull();
  expect(popup().textContent).toContain("Avery Chen");
  await click(button("Close", popup()));
  await waitClosed();
});

it("writes drawer copies back on confirm only and reveals a marked row's errors on open", async () => {
  await mount();
  const block = section("Page form with items");
  // Cancelling a changed copy asks with the item copy and leaves the page as it was.
  await click(button("Edit", row(block, "A4 paper, 5 reams")));
  expect(popup().querySelector("h2")?.textContent).toBe("Edit item");
  await type(field("name"), "A3 paper");
  await click(button("Cancel", popup()));
  expect(prompt()?.textContent).toContain("Discard changes to this item?");
  await click(button("Discard", prompt() ?? document));
  await waitClosed();
  expect(rowNames(block)).toStrictEqual(["A4 paper, 5 reams", "Toner cartridge"]);
  // A confirmed new item joins the page form without submitting it.
  await click(button("Add item", block));
  await type(field("name"), "Stapler");
  await type(field("unitPrice"), "12.5");
  await click(button("Add", popup()));
  await waitClosed();
  expect(rowNames(block)).toStrictEqual(["A4 paper, 5 reams", "Toner cartridge", "Stapler"]);
  expect(block.querySelector("[role=status]")).toBeNull();
  // The page's own submit checks the rows: the invalid one is marked and nothing is submitted.
  await click(button("Submit order", block));
  await wait(50);
  expect(row(block, "Toner cartridge").textContent).toContain(
    "Quantity: Enter a value of at least 1.",
  );
  expect(row(block, "Stapler").textContent).not.toContain("Enter a value");
  expect(block.textContent).toContain("Fix the marked items before submitting.");
  expect(block.querySelector("[role=status]")).toBeNull();
  // A new item opens clean even after the page checked its rows.
  await click(button("Add item", block));
  await wait(50);
  expect(field("name").getAttribute("aria-invalid")).toBe("false");
  expect(popup().querySelector('[data-slot="field-error"]')).toBeNull();
  expect(popup().querySelector('[data-slot="form-summary"]')?.textContent).toBe("");
  await click(button("Cancel", popup()));
  expect(prompt()).toBeNull();
  await waitClosed();
  // Editing the marked row shows its errors at once; the corrected copy clears the mark.
  await click(button("Edit", row(block, "Toner cartridge")));
  await vi.waitFor(() => expect(field("quantity").getAttribute("aria-invalid")).toBe("true"));
  expect(popup().textContent).toContain("Enter a value of at least 1.");
  await type(field("quantity"), "2");
  await click(button("Apply", popup()));
  await waitClosed();
  expect(row(block, "Toner cartridge").textContent).not.toContain("Enter a value");
  expect(block.textContent).not.toContain("Fix the marked items");
  await click(button("Submit order", block));
  expect(button("Add item", block).disabled).toBe(true);
  await wait(900);
  expect(button("Add item", block).disabled).toBe(false);
  expect(block.querySelector("[role=status]")?.textContent).toBe(
    "Order submitted (simulated). Items: 3.",
  );
});

it("keeps the tag dialog open with a fresh form while Create another is checked", async () => {
  await mount();
  const block = section("Create and continue");
  const tags = () =>
    [...block.querySelectorAll('[data-slot="badge"]')].map((badge) => badge.textContent);
  await click(button("New tag", block));
  // Stacked on phones, the choice sits above the actions, as the footer's start does on desktop.
  const another = popup().querySelector('[data-slot="dialog-footer"] label');
  expect(another?.className).toContain("order-last");
  expect(another?.className).toContain("sm:order-none");
  await type(field("name"), "Billing");
  await click(popup().querySelector('[data-slot="dialog-footer"] [role=checkbox]'));
  // A pointer press focuses Create, as in the browser.
  await act(async () => button("Create", popup()).focus());
  await click(button("Create", popup()));
  await wait(700);
  expect(hasPopup()).toBe(true);
  expect(field("name").value).toBe("");
  // The next entry starts in Name.
  await vi.waitFor(() => expect(document.activeElement).toBe(field("name")));
  expect(popup().querySelector("[role=status]")?.textContent).toBe(
    "Created “Billing”. Add the next tag.",
  );
  expect(tags()).toStrictEqual(["Urgent", "Finance", "Billing"]);
  // Unchecked, the next save closes the dialog.
  await type(field("name"), "Travel");
  await click(popup().querySelector('[data-slot="dialog-footer"] [role=checkbox]'));
  await click(button("Create", popup()));
  await wait(700);
  await waitClosed();
  expect(tags()).toStrictEqual(["Urgent", "Finance", "Billing", "Travel"]);
});
