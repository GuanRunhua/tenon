import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  meQueryOptions,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import {
  ACCOUNT,
  button,
  decide,
  editButton,
  editor,
  isEditing,
  KEYWORD_DEBOUNCE_MS,
  mount,
  named,
  namedInput,
  prompt,
  region,
  setUpEditableTable,
  tearDownEditableTable,
  type,
  typeNumber,
} from "#test/editable-table.tsx";

beforeEach(async () => {
  await setUpEditableTable();
});
afterEach(() => {
  tearDownEditableTable();
});

const keyword = page.getByRole("searchbox", { name: "Search" });

for (const memory of [true, false]) {
  for (const method of [
    "setSearch",
    "replaceSearch",
    "clearFilters",
    "setFilter",
    "setFilterValues",
  ] as const) {
    it(`guards original ${memory ? "memory" : "URL"} ${method} with decline, acceptance and no duplicate transition`, async () => {
      const app = await mount({
        memory,
        initial: memory ? "/records" : "/records?q=Original&foreign=kept#anchor",
      });
      if (memory) {
        await app.get().setSearch({ q: "Original" });
      }
      await userEvent.click(editButton());
      await type(editor(), "Kept draft");
      const original = app.get().search;
      const href = app.router.state.location.href;
      const historyLength = app.router.history.length;
      function change() {
        const table = app.get();
        if (method === "setSearch") {
          return table.setSearch({ q: "Next" });
        }
        if (method === "replaceSearch") {
          return table.replaceSearch({ q: "Next" });
        }
        if (method === "clearFilters") {
          return table.clearFilters();
        }
        if (method === "setFilter") {
          return table.setFilter({
            combinator: "and",
            rules: [{ field: "name", operator: "=", value: "Next" }],
          });
        }
        return table.setFilterValues({ name: "Next" });
      }
      void change();
      await decide(
        false,
        `${memory ? "memory" : "URL"} ${method} FIRST href=${app.router.state.location.href} dirty=${app.guard().hasProtection()} sealed=${app.guard().isSealed()}`,
      );
      await expect.poll(() => prompt.query()).toBeNull();
      expect(app.get().search).toStrictEqual(original);
      expect(app.router.state.location.href).toBe(href);
      expect(app.router.history.length).toBe(historyLength);
      expect(editor().value).toBe("Kept draft");
      void change();
      await decide(
        true,
        `${memory ? "memory" : "URL"} ${method} SECOND href=${app.router.state.location.href} dirty=${app.guard().hasProtection()} sealed=${app.guard().isSealed()}`,
      );
      await expect.poll(() => isEditing()).toBe(false);
      expect(app.get().search).not.toStrictEqual(original);
      // One accepted transition, so no second prompt follows.
      expect(prompt.query()).toBeNull();
    });
  }
}

it("does not prompt for normalized no-op and retires clean accepted sessions", async () => {
  const app = await mount({ memory: true });
  await userEvent.click(editButton());
  await app.get().setSearch({ q: undefined });
  expect(prompt.query()).toBeNull();
  expect(editor().value).toBe("Alpha");
  await app.get().setSearch({ q: "Next" });
  await expect.poll(() => isEditing()).toBe(false);
  expect(app.get().search.q).toBe("Next");
  expect(prompt.query()).toBeNull();
});

it("declines dirty row switching, allows explicit Cancel and clean switches without another prompt", async () => {
  await mount();
  await userEvent.click(editButton());
  await type(editor(), "Draft");
  await userEvent.click(editButton("b"));
  await decide(false);
  await expect.poll(() => prompt.query()).toBeNull();
  expect(editor().value).toBe("Draft");
  await userEvent.click(editButton("b"));
  await decide(true);
  await expect.poll(() => namedInput("b Name").value).toBe("Bravo");
  await userEvent.click(button("Cancel"));
  await expect.poll(() => isEditing()).toBe(false);
  expect(prompt.query()).toBeNull();
});

it("honors ordinary Form cohabitation, two table guards, async policy rejection and session-end cache priority", async () => {
  const app = await mount({ second: true, ordinary: true });
  await userEvent.click(editButton("a", region("First")));
  await type(editor(), "First draft");
  await userEvent.click(editButton("b", region("Second")));
  await type(namedInput("b Name"), "Second draft");
  await type(namedInput("Ordinary note"), "Ordinary draft");
  app.policy(async () => false);
  void app.router.navigate({ href: "/other" });
  await decide(true);
  await expect.poll(() => prompt.query()).toBeNull();
  await expect.poll(() => app.router.state.status).toBe("idle");
  expect(app.router.state.location.pathname).toBe("/records");
  expect(namedInput("a Name").value).toBe("First draft");
  expect(namedInput("b Name").value).toBe("Second draft");
  expect(namedInput("Ordinary note").value).toBe("Ordinary draft");
  removeCachedAccount(app.queryClient);
  expect(app.queryClient.getQueryData(meQueryOptions.queryKey)).toBeUndefined();
  // The ordinary owner intentionally still protects its own form; table owners retire cached-session priority.
  expect(app.guard().hasProtection()).toBe(true);
});

it("consumes one declined keyword draft through metadata renders and applies newer text once accepted", async () => {
  const app = await mount({ memory: true });
  await userEvent.click(editButton());
  await type(editor(), "Row draft");
  await userEvent.click(button("Show search"));
  await userEvent.fill(keyword, "First keyword");
  // The debounced keyword asks once typing pauses; decide waits for that confirmation.
  await decide(false);
  await expect.poll(() => prompt.query()).toBeNull();
  // A metadata render must not ask again, even after a whole debounce in real time.
  const declined = performance.now();
  app.render();
  await expect
    .poll(() => performance.now() - declined)
    .toBeGreaterThanOrEqual(KEYWORD_DEBOUNCE_MS * 2);
  expect(prompt.query()).toBeNull();
  await expect.element(keyword).toHaveValue("First keyword");
  expect(editor().value).toBe("Row draft");
  await userEvent.fill(keyword, "Second keyword");
  await decide(true);
  await expect.poll(() => app.get().search.q).toBe("Second keyword");
  await expect.poll(() => isEditing()).toBe(false);
  await expect.element(keyword).toHaveValue("Second keyword");
  expect(prompt.query()).toBeNull();
});

it("retires a keyword confirmation after actual automatic memory source correction", async () => {
  const app = await mount({ memory: true });
  await app.get().setSearch({ page: 2 });
  await expect.poll(() => app.get().search.page).toBe(2);
  await userEvent.click(editButton());
  await type(editor(), "Keep correction draft");
  await userEvent.click(button("Show search"));
  await userEvent.fill(keyword, "Retired keyword");
  await expect.poll(() => prompt.query()).not.toBeNull();
  await app.correction(1);
  await expect.poll(() => app.get().search.page).toBeUndefined();
  await decide(true);
  await expect.poll(() => prompt.query()).toBeNull();
  expect(app.get().search.q).toBeUndefined();
  expect(editor().value).toBe("Keep correction draft");
});

it("retires queued deliberate intents when the public editable child leaves a still-mounted controller", async () => {
  const app = await mount({ memory: true });
  await userEvent.click(editButton());
  await type(editor(), "Lifetime draft");
  void app.get().setSearch({ q: "First queued" });
  void app.get().setSearch({ sort: "-name" });
  await expect.poll(() => prompt.query()).not.toBeNull();
  app.visible(false);
  await expect.poll(() => prompt.query()).toBeNull();
  expect(app.get().search.q).toBeUndefined();
  expect(app.get().search.sort).toBeUndefined();
  app.visible(true);
  await expect.poll(() => document.querySelector("[data-editable-row-id]")).not.toBeNull();
  expect(isEditing()).toBe(false);
});

it("waits for accepted scalar popup Apply and treats discard cancellation separately from rule validation", async () => {
  const app = await mount({ memory: true });
  await userEvent.click(editButton());
  await type(editor(), "Popup draft");
  await userEvent.click(page.getByRole("button", { name: /Filter Budget/ }));
  const popup = page.getByRole("dialog");
  await expect.element(popup).toBeVisible();
  const input = popup.getByRole("spinbutton").element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Missing filter draft");
  }
  await typeNumber(input, "8");
  await userEvent.keyboard("{Enter}");
  expect(app.writes).not.toHaveBeenCalled();
  await userEvent.click(button("Apply", popup));
  await decide(false);
  await expect.poll(() => prompt.query()).toBeNull();
  expect(popup.element().isConnected).toBe(true);
  expect(input.value).toBe("8");
  expect(popup.element().textContent).not.toMatch(/conditions allowed/);
  expect(app.get().search.budget).toBeUndefined();
  await userEvent.click(button("Apply", popup));
  await decide(true);
  await expect.poll(() => app.get().search.budget).toBe(8);
  await expect.poll(() => isEditing()).toBe(false);
});

it("does not let an old business attempt close a new session after cache-priority departure", async () => {
  const app = await mount();
  const hold = Promise.withResolvers<void>();
  app.waitWrite(hold.promise);
  await userEvent.click(editButton());
  await type(editor(), "Old write");
  await userEvent.click(button("Save"));
  await expect.poll(() => app.writes.mock.calls).toHaveLength(1);
  removeCachedAccount(app.queryClient);
  await app.router.navigate({ href: "/other" });
  await expect.element(page.getByText("Other page")).toBeVisible();
  setCachedAccount(app.queryClient, ACCOUNT);
  await app.router.navigate({ href: "/records" });
  await expect
    .poll(() => document.querySelector('[data-editable-row-id="b"]:enabled'))
    .not.toBeNull();
  app.waitWrite(undefined);
  await userEvent.click(editButton("b"));
  await type(editor(), "New session");
  hold.resolve();
  // The old write settles without closing or changing the new row.
  await Promise.resolve();
  await expect.element(named("b Name")).toHaveValue("New session");
  expect(isEditing()).toBe(true);
  expect(app.writes).toHaveBeenCalledOnce();
});

it("keeps the actual original memory-controller boundary registered through StrictMode effect replay", async () => {
  const app = await mount({ memory: true, strict: true });
  await userEvent.click(editButton());
  await type(editor(), "Strict retained draft");
  void app.get().setSearch({ q: "Protected" });
  await decide(false);
  await expect.poll(() => prompt.query()).toBeNull();
  expect(app.get().search.q).toBeUndefined();
  expect(editor().value).toBe("Strict retained draft");
});

it("revalidates native edits during an async policy and preserves the accepted seal through actual Router resolution", async () => {
  const app = await mount();
  const policy = Promise.withResolvers<boolean>();
  app.policy(() => policy.promise);
  await userEvent.click(editButton());
  await type(editor(), "Before policy");
  void app.get().setSearch({ q: "Declined stale" });
  await decide(true);
  await expect.poll(() => prompt.query()).toBeNull();
  await type(editor(), "During policy");
  policy.resolve(true);
  await expect.poll(() => prompt.query()).toBeNull();
  expect(app.get().search.q).toBeUndefined();
  expect(editor().value).toBe("During policy");
  app.policy(undefined);
  const loader = Promise.withResolvers<void>();
  app.holdLoader(loader.promise);
  void app.router.navigate({ href: "/other" });
  await decide(true);
  await expect.poll(() => app.guard().isSealed()).toBe(true);
  const reads = app.request.mock.calls.length;
  await userEvent.click(page.getByRole("button", { name: "Refresh", exact: true }));
  void app.get().setSearch({ q: "Sealed" });
  expect(app.request.mock.calls.length).toBe(reads);
  loader.resolve();
  await expect.poll(() => app.router.state.location.pathname).toBe("/other");
  await expect.poll(() => app.guard().isSealed()).toBe(false);
  expect(app.request.mock.calls.length).toBe(reads);
});

it("preserves queued functional composition after one accepted row transition within the same table binding", async () => {
  const app = await mount({ memory: true });
  await userEvent.click(editButton());
  await type(editor(), "Queued draft");
  void app.get().setSearch({ q: "Combined" });
  void app.get().setSearch({ sort: "-name" });
  await decide(true);
  await expect
    .poll(() => ({ q: app.get().search.q, sort: app.get().search.sort }))
    .toStrictEqual({ q: "Combined", sort: "-name" });
  expect(prompt.query()).toBeNull();
  expect(isEditing()).toBe(false);
});

it("protects an original memory-controller query while preserving the other table's query and native editor", async () => {
  const app = await mount({ memory: true, second: true });
  await userEvent.click(editButton("a", region("First")));
  await type(namedInput("a Name"), "First memory draft");
  await userEvent.click(editButton("b", region("Second")));
  await type(namedInput("b Name"), "Second memory draft");
  const firstInput = namedInput("a Name");
  const secondInput = namedInput("b Name");
  const href = app.router.history.location.href;
  const secondSearch = app.get("Second").search;
  const secondQuery = app.get("Second").query.data;
  void app.get("First").setSearch({ q: "Local" });
  await decide(false);
  await expect.poll(() => prompt.query()).toBeNull();
  expect(app.get("First").search.q).toBeUndefined();
  expect(namedInput("a Name")).toBe(firstInput);
  expect(firstInput.value).toBe("First memory draft");
  expect(namedInput("b Name")).toBe(secondInput);
  expect(secondInput.value).toBe("Second memory draft");
  expect(app.get("Second").search).toBe(secondSearch);
  expect(app.get("Second").query.data).toBe(secondQuery);
  void app.get("First").setSearch({ q: "Local" });
  await decide(true);
  await expect.poll(() => app.get("First").search.q).toBe("Local");
  await expect.poll(() => isEditing(region("First").element())).toBe(false);
  expect(app.get("First").input.q).toBe("Local");
  expect(app.get("Second").input.q).toBeUndefined();
  expect(app.get("Second").search).toBe(secondSearch);
  expect(app.get("Second").query.data).toBe(secondQuery);
  expect(namedInput("b Name")).toBe(secondInput);
  expect(secondInput.value).toBe("Second memory draft");
  expect(app.router.history.location.href).toBe(href);
  expect(app.writes).not.toHaveBeenCalled();
});
