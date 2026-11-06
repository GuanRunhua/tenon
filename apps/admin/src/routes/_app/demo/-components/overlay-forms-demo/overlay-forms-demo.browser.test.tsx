import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";

import { OverlayFormsDemo } from "./overlay-forms-demo.tsx";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
let router: ReturnType<typeof createRouter> | undefined;
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
  queryClient.clear();
  router?.history.destroy();
  router = undefined;
});

// The Demo under the signed-in layout's DialogProvider, which hosts every opened overlay.
async function renderDemo() {
  const layout = createRootRoute({
    component: () => (
      <DialogProvider>
        <Outlet />
      </DialogProvider>
    ),
  });
  router = createRouter({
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
  await render(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>
    </StrictMode>,
  );
}

// The Demo card with this title.
function section(title: string) {
  const heading = page.getByRole("heading", { name: title, level: 2, exact: true }).element();
  const element = heading?.closest("section");
  if (!element) {
    throw new Error(`Missing section ${title}`);
  }
  return element;
}
// The open overlay; the discard prompt is an alertdialog of its own.
function popup() {
  const element = page.getByRole("dialog").elements()[0];
  if (!element) {
    throw new Error("Missing overlay");
  }
  return element;
}
function hasPopup() {
  return page.getByRole("dialog").elements().length > 0;
}
function prompt() {
  return page.getByRole("alertdialog").elements()[0] ?? null;
}
function button(label: string, scope: Element = document.body) {
  return page.elementLocator(scope).getByRole("button", { name: label, exact: true });
}

function field(name: "name" | "unitPrice" | "quantity") {
  const label = { name: /^(Name|Item)$/, unitPrice: "Unit price", quantity: "Quantity" }[name];
  const element = page
    .getByRole("dialog")
    .getByRole("textbox", { name: label, exact: true })
    .element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("Missing field " + name);
  }
  return element;
}

function rowNames(block: Element) {
  return page
    .elementLocator(block)
    .getByRole("row")
    .elements()
    .filter((element) => element.querySelector("td") !== null)
    .map((row) => row.querySelector("td span")?.textContent);
}
function row(block: Element, name: string) {
  const element = page
    .elementLocator(block)
    .getByRole("row")
    .elements()
    .filter((element) => element.querySelector("td") !== null)
    .find((item) => item.querySelector("td span")?.textContent === name);
  if (!element) {
    throw new Error(`Missing row ${name}`);
  }
  return element;
}

it("saves an edited record and prompts to discard only a real change", async () => {
  await renderDemo();
  const block = section("Edit record");
  await userEvent.click(button("Edit", block));
  expect(
    (page.elementLocator(popup()).getByRole("heading", { level: 2 }).elements()[0] ?? null)
      ?.textContent,
  ).toBe("Edit member");
  expect(field("name").value).toBe("Avery Chen");
  await userEvent.click(field("name"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "Avery Stone");
  await userEvent.click(button("Cancel", popup()));
  expect(prompt()?.textContent).toContain("Discard changes?");
  await userEvent.click(button("Keep editing", prompt() ?? document.body));
  await expect.poll(() => prompt()).toBeNull();
  // Changed back to the opening value, the dialog closes without asking.
  await userEvent.click(field("name"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "Avery Chen");
  await userEvent.click(button("Cancel", popup()));
  expect(prompt()).toBeNull();
  await expect.poll(hasPopup).toBe(false);
  expect(page.elementLocator(block).getByRole("status").elements()[0] ?? null).toBeNull();
  await userEvent.click(button("Edit", block));
  await userEvent.click(field("name"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "Avery Stone");
  const save = button("Save", popup()).element();
  await userEvent.click(save);
  await expect.element(save).toHaveAttribute("aria-busy", "true");
  await expect.poll(hasPopup).toBe(false);
  await expect
    .poll(() => (page.elementLocator(block).getByRole("status").elements()[0] ?? null)?.textContent)
    .toBe("Saved Avery Stone.");
  expect(block.textContent).toContain("Editor · avery@example.com");
  expect(block.textContent).not.toContain("Avery Chen");
});

it("shows the next save result the tool chooses in the record dialog", async () => {
  await renderDemo();
  const block = section("Edit record");
  await userEvent.click(page.getByLabelText("Next save result", { exact: true }));
  await userEvent.click(page.getByRole("option", { name: "Email already in use", exact: true }));
  await userEvent.click(button("Edit", block));
  await userEvent.click(button("Save", popup()));
  await expect.poll(() => popup().textContent).toContain("This email address is already in use.");
  await userEvent.click(button("Cancel", popup()));
  await expect.poll(hasPopup).toBe(false);
  await userEvent.click(page.getByLabelText("Next save result", { exact: true }));
  await userEvent.click(page.getByRole("option", { name: "Could not confirm", exact: true }));
  await userEvent.click(button("Edit", block));
  await userEvent.click(button("Save", popup()));
  await expect
    .poll(() => popup().querySelector('[data-slot="overlay-form-message"]')?.textContent)
    .toBe(
      "This change may already be saved. Close this dialog and check the list before saving again.",
    );
  await userEvent.click(button("Cancel", popup()));
  await expect.poll(hasPopup).toBe(false);
  expect(block.textContent).toContain("Avery Chen");
});

it("opens a selected record read-only from View", async () => {
  await renderDemo();
  const block = section("Edit record");
  await userEvent.click(page.elementLocator(block).getByRole("checkbox"));
  await userEvent.click(button("View", block));
  expect(
    (page.elementLocator(popup()).getByRole("heading", { level: 2 }).elements()[0] ?? null)
      ?.textContent,
  ).toBe("Member details");
  expect(popup().textContent).toContain("Avery Chen");
  await userEvent.click(button("Close", popup()).last());
  await expect.poll(hasPopup).toBe(false);
});

it("writes drawer copies back on confirm only and reveals a marked row's errors on open", async () => {
  await renderDemo();
  const block = section("Page form with items");
  // Cancelling a changed copy asks with the item copy and leaves the page as it was.
  await userEvent.click(button("Edit", row(block, "A4 paper, 5 reams")));
  expect(
    (page.elementLocator(popup()).getByRole("heading", { level: 2 }).elements()[0] ?? null)
      ?.textContent,
  ).toBe("Edit item");
  await userEvent.click(field("name"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "A3 paper");
  await userEvent.click(button("Cancel", popup()));
  expect(prompt()?.textContent).toContain("Discard changes to this item?");
  await userEvent.click(button("Discard", prompt() ?? document.body));
  await expect.poll(hasPopup).toBe(false);
  expect(rowNames(block)).toStrictEqual(["A4 paper, 5 reams", "Toner cartridge"]);
  // A confirmed new item joins the page form without submitting it.
  await userEvent.click(button("Add item", block));
  await userEvent.click(field("name"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "Stapler");
  await userEvent.click(field("unitPrice"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "12.5");
  await userEvent.click(button("Add", popup()));
  await expect.poll(hasPopup).toBe(false);
  expect(rowNames(block)).toStrictEqual(["A4 paper, 5 reams", "Toner cartridge", "Stapler"]);
  expect(page.elementLocator(block).getByRole("status").elements()[0] ?? null).toBeNull();
  // The page's own submit checks the rows: the invalid one is marked and nothing is submitted.
  await userEvent.click(button("Submit order", block));
  await expect
    .poll(() => row(block, "Toner cartridge").textContent)
    .toContain("Quantity: Enter a value of at least 1.");
  expect(row(block, "Stapler").textContent).not.toContain("Enter a value");
  expect(block.textContent).toContain("Fix the marked items before submitting.");
  expect(page.elementLocator(block).getByRole("status").elements()[0] ?? null).toBeNull();
  // A new item opens clean even after the page checked its rows.
  await userEvent.click(button("Add item", block));
  await expect.element(field("name")).toHaveAttribute("aria-invalid", "false");
  expect(popup().querySelector('[data-slot="field-error"]')).toBeNull();
  expect(popup().querySelector('[data-slot="form-summary"]')?.textContent).toBe("");
  await userEvent.click(button("Cancel", popup()));
  expect(prompt()).toBeNull();
  await expect.poll(hasPopup).toBe(false);
  // Editing the marked row shows its errors at once; the corrected copy clears the mark.
  await userEvent.click(button("Edit", row(block, "Toner cartridge")));
  await expect.poll(() => field("quantity").getAttribute("aria-invalid")).toBe("true");
  expect(popup().textContent).toContain("Enter a value of at least 1.");
  await userEvent.click(field("quantity"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "2");
  await userEvent.click(button("Apply", popup()));
  await expect.poll(hasPopup).toBe(false);
  expect(row(block, "Toner cartridge").textContent).not.toContain("Enter a value");
  expect(block.textContent).not.toContain("Fix the marked items");
  await userEvent.click(button("Submit order", block));
  await expect.element(button("Add item", block)).toBeDisabled();
  await expect.element(button("Add item", block)).toBeEnabled();
  await expect
    .poll(() => (page.elementLocator(block).getByRole("status").elements()[0] ?? null)?.textContent)
    .toBe("Order submitted (simulated). Items: 3.");
});

it("keeps the tag dialog open with a fresh form while Create another is checked", async () => {
  await renderDemo();
  const block = section("Create and continue");
  const tags = () =>
    [...block.querySelectorAll('[data-slot="badge"]')].map((badge) => badge.textContent);
  await userEvent.click(button("New tag", block));
  await userEvent.click(field("name"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "Billing");
  await userEvent.click(
    page.getByRole("dialog").getByRole("checkbox", { name: "Create another", exact: true }),
  );
  await userEvent.click(button("Create", popup()));
  await expect.element(field("name")).toHaveValue("");
  expect(hasPopup()).toBe(true);
  // The next entry starts in Name.
  await expect.poll(() => document.activeElement).toBe(field("name"));
  expect(
    (page.elementLocator(popup()).getByRole("status").elements()[0] ?? null)?.textContent,
  ).toBe("Created “Billing”. Add the next tag.");
  expect(tags()).toStrictEqual(["Urgent", "Finance", "Billing"]);
  // Unchecked, the next save closes the dialog.
  await userEvent.click(field("name"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "Travel");
  await userEvent.click(
    page.getByRole("dialog").getByRole("checkbox", { name: "Create another", exact: true }),
  );
  await userEvent.click(button("Create", popup()));
  await expect.poll(hasPopup).toBe(false);
  expect(tags()).toStrictEqual(["Urgent", "Finance", "Billing", "Travel"]);
});
