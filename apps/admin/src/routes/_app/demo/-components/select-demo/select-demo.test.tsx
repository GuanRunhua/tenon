// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { SelectDemo } from "./select-demo.tsx";

const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;

// Mount with the real translation owner, the route's namespace and a Query cache; the role
// fields read nothing until their menus open.
async function mount(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>{element}</QueryClientProvider>
      </I18nextProvider>,
    ),
  );
}
// Await native async submission and validation after an actual click.
async function click(element: Element | null) {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Clickable element missing");
  }
  await act(async () => {
    element.click();
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}
// Parse a state panel's JSON; a dash means nothing has been submitted yet.
function readPanel(selector: string): unknown {
  const text = document.querySelector(`${selector} [role="group"]`)?.textContent ?? "";
  return text === "" ? null : JSON.parse(text);
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("keeps numbers, null and arrays in the model and submits them unchanged", async () => {
  await mount(<SelectDemo config={{}} />);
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
  await click(document.querySelector('button[type="submit"]'));
  expect(readPanel("[data-demo-payload]")).toStrictEqual(model);
  expect(document.querySelector('[role="status"].text-success')?.textContent).toBe(
    i18n.t("demo:formDemo.submitted"),
  );
  // A later failed submit takes the success text away; the inspector keeps the last payload.
  await click(
    document
      .querySelectorAll("[data-form-field]")[1]
      ?.querySelector('[data-slot="combobox-clear"]') ?? null,
  );
  await click(document.querySelector('button[type="submit"]'));
  expect(document.querySelector('[data-slot="field-error"]')?.textContent).toBe(
    i18n.t("demo:formDemo.selectFields.skillsRequired"),
  );
  expect(document.querySelector('[role="status"].text-success')).toBeNull();
  expect(readPanel("[data-demo-payload]")).toStrictEqual(model);
});

it("shows every scene's default read-only display, naming the seeded role at once", async () => {
  await mount(<SelectDemo config={{ readOnly: true }} />);
  // The text each display shows, without the visually hidden text a loading name adds for screen
  // readers.
  const regions = () =>
    [...document.querySelectorAll(".tenon-form-read-only")].map((region) => {
      const shown = region.cloneNode(true);
      if (shown instanceof Element) {
        for (const hidden of shown.querySelectorAll(".sr-only")) {
          hidden.remove();
        }
      }
      return shown.textContent;
    });
  const loading = i18n.t("form.loadingName");
  expect(regions()).toStrictEqual([
    "Sydney",
    "AccessibilityTestingDesign+1",
    "Draft",
    "Low",
    "Australia/Sydney",
    "Seeded example role",
    `${loading}${loading}`,
    "AccessibilityTestingDesign+2",
    "Asia Pacific",
  ]);
  // Names read on their own wait for Loading's 300ms delay before they show.
  const reviewerLoading = document
    .querySelectorAll(".tenon-form-read-only")
    .item(6)
    .querySelectorAll<HTMLElement>(".animate-loading-reveal");
  expect(
    [...reviewerLoading].map((element) => element.style.getPropertyValue("--loading-delay")),
  ).toStrictEqual(["300ms", "300ms"]);
  // The example resolver names one reviewer and leaves the other unavailable beside its short
  // reference.
  await vi.waitFor(() =>
    expect(regions()[6]).toBe(
      `${i18n.t("demo:formDemo.selectFields.archivedRole")}${i18n.t("form.nameUnavailable")}·…-unknown`,
    ),
  );
});

// Find a field's combobox input through the field label that names it.
function combobox(label: string) {
  for (const element of document.querySelectorAll<HTMLInputElement>('input[role="combobox"]')) {
    const labelId = element.getAttribute("aria-labelledby") ?? "";
    if (document.getElementById(labelId)?.textContent === label) {
      return element;
    }
  }
  throw new Error(`Combobox ${label} missing`);
}
// Open a field's menu, report whether it renders virtual rows and close it again.
async function rendersVirtualRows(label: "city" | "timeZone") {
  const input = combobox(i18n.t(`demo:formDemo.selectFields.${label}`));
  const press = (key: string) =>
    act(async () =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
    );
  await act(async () => {
    input.focus();
    input.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
    );
  });
  const rows = [...document.querySelectorAll('[role="option"]')];
  await press("Escape");
  return rows.length > 0 && rows.every((row) => row.hasAttribute("data-index"));
}

// Open a field's menu and type a search into it, as the keyboard does.
async function search(label: "city" | "timeZone" | "owner", text: string) {
  const input = combobox(i18n.t(`demo:formDemo.selectFields.${label}`));
  await act(async () => {
    input.focus();
    input.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
    );
  });
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  });
}
function rows() {
  return [...document.querySelectorAll('[role="option"]')];
}
// The text of each search mark inside an element, in document order.
function markTexts(element: Element | undefined) {
  return [...(element?.querySelectorAll("mark") ?? [])].map((mark) => mark.textContent);
}

it("highlights the search in static, virtual and role rows, the role name and key both", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.getAttribute("role") === "listbox" ? 200 : 28;
  });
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
  await mount(<SelectDemo config={{}} />);
  await search("city", "syd");
  expect(rows().map((row) => row.textContent)).toStrictEqual(["Sydney"]);
  expect(markTexts(rows()[0])).toStrictEqual(["Syd"]);
  await search("timeZone", "sydney");
  expect(rows().every((row) => row.hasAttribute("data-index"))).toBe(true);
  expect(rows().map((row) => row.textContent)).toStrictEqual(["Australia/Sydney"]);
  expect(markTexts(rows()[0])).toStrictEqual(["Sydney"]);
  await search("owner", "fin");
  await vi.waitFor(() => expect(markTexts(rows()[0])).toStrictEqual(["Fin", "fin"]));
  expect(rows()[0]?.textContent).toBe("Finance operator finance-operator");
});

it("applies the panel's Form-level virtual list to fields without their own setting", async () => {
  // jsdom has no layout; the virtual list renders rows only into a list with a height.
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.getAttribute("role") === "listbox" ? 200 : 28;
  });
  await mount(<SelectDemo config={{ select: { virtual: false } }} />);
  expect(await rendersVirtualRows("city")).toBe(false);
  expect(await rendersVirtualRows("timeZone")).toBe(true);
  await act(async () => root?.unmount());
  await mount(<SelectDemo config={{ select: { virtual: true } }} />);
  expect(await rendersVirtualRows("city")).toBe(true);
});
