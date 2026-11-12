import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { SelectDemo } from "./select-demo.tsx";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
// Inspect the real JSON viewer so absent fields and native values stay observable.
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});

// Mount with the real translation owner, the route's namespace and a Query cache; the role
// fields read nothing until their menus open.
// Parse a state panel's JSON; a dash means nothing has been submitted yet.
function readPanel(selector: string): unknown {
  const text =
    page
      .getByRole("group", {
        name: selector === "[data-demo-model]" ? "Current model" : "Last submitted payload",
        exact: true,
      })
      .elements()[0]?.textContent ?? "";
  return text === "" ? null : JSON.parse(text);
}

afterEach(() => {
  vi.restoreAllMocks();
  queryClient.clear();
});

it("keeps numbers, null and arrays in the model and submits them unchanged", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <SelectDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  const model = readPanel("[data-demo-model]");
  expect(model).toStrictEqual({
    city: "sydney",
    skills: ["accessibility", "testing", "design", "security"],
    status: "draft",
    priority: 0,
    timeZone: "Australia/Sydney",
    ownerRoleId: "demo-role-seeded",
    reviewerRoleIds: ["demo-role-archived", "demo-role-unknown"],
    endorsedSkills: ["accessibility", "testing", "design", "writing", "research"],
    region: "apac",
  });
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect.poll(() => readPanel("[data-demo-payload]")).toStrictEqual(model);
  expect(
    (
      page
        .getByRole("status")
        .elements()
        .find((element) => element.textContent === i18n.t("demo:formDemo.submitted")) ?? null
    )?.textContent,
  ).toBe(i18n.t("demo:formDemo.submitted"));
  // A later failed submit takes the success text away; the inspector keeps the last payload.
  await userEvent.click(page.getByRole("button", { name: "Clear Skills", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect
    .poll(() => document.querySelector('[data-slot="field-error"]')?.textContent)
    .toBe(i18n.t("demo:formDemo.selectFields.skillsRequired"));
  expect(
    page
      .getByRole("status")
      .elements()
      .find((element) => element.textContent === i18n.t("demo:formDemo.submitted")) ?? null,
  ).toBeNull();
  expect(readPanel("[data-demo-payload]")).toStrictEqual(model);
});

// Find a field's combobox input through the field label that names it.
// Open a field's menu and type a search into it, as the keyboard does.
// The text of each search mark inside an element, in document order.
function markTexts(element: Element | undefined) {
  return [...(element?.querySelectorAll("mark") ?? [])].map((mark) => mark.textContent);
}

it("highlights the search in both the role name and key of a role row", async () => {
  // Every role page read answers with one role, whatever the search.
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({
      json: {
        items: [
          {
            id: "0b5d5f4e-9a51-4c1e-8e43-6a2f0c7d1e21",
            key: "finance-operator",
            name: { en: "Finance operator" },
            status: "active",
            permissions: [],
            memberCount: 0,
            createdAt: "2026-10-01T00:00:00.000Z",
            version: 0,
          },
        ],
        pagination: {
          page: 1,
          pageSize: 3,
          total: 1,
          pageCount: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    }),
  );
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <SelectDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await userEvent.fill(
    page.getByRole("combobox", { name: i18n.t("demo:formDemo.selectFields.owner"), exact: true }),
    "fin",
  );
  await expect
    .poll(() => markTexts(page.getByRole("option").elements()[0]))
    .toStrictEqual(["Fin", "fin"]);
  expect(page.getByRole("option").elements()[0]?.textContent).toBe(
    "Finance operator finance-operator",
  );
});

it("names the reviewers its example resolver knows when read-only, leaving the other unavailable", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <SelectDemo config={{ readOnly: true }} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  // The reviewers' display text, without the visually hidden text a loading name adds for screen
  // readers.
  const reviewers = () => {
    const shown = document.querySelectorAll(".tenon-form-read-only").item(6).cloneNode(true);
    if (shown instanceof Element) {
      for (const hidden of shown.querySelectorAll(".sr-only")) {
        hidden.remove();
      }
    }
    return shown.textContent;
  };
  await expect
    .poll(() => reviewers())
    .toBe(
      `${i18n.t("demo:formDemo.selectFields.archivedRole")}${i18n.t("form.nameUnavailable")}·…-unknown`,
    );
});
