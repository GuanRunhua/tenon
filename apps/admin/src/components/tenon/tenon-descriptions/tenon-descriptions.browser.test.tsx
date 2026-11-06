import { RiTimeLine } from "@remixicon/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonDescriptions } from "./tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "./tenon-descriptions.tsx";

const CONTACT = {
  name: "Lin Mei",
  notes: "Prefers email",
  role: "Auditor",
  region: "North",
  team: "Operations",
};

async function mount(content: ReactNode) {
  // Wide enough for one 20rem cell, so the block keeps labels beside values unless told otherwise.
  return render(
    <I18nextProvider i18n={createI18n()}>
      <div style={{ width: "24rem" }}>{content}</div>
    </I18nextProvider>,
  );
}

function box(text: string) {
  return page.getByText(text, { exact: true }).element().getBoundingClientRect();
}

// Where a value sits relative to its label.
function arrangement(label: string, value: string) {
  const term = box(label);
  const definition = box(value);
  if (definition.left >= term.right && definition.top < term.bottom) {
    return "beside";
  }
  if (definition.top >= term.bottom && Math.abs(definition.left - term.left) < 1) {
    return "below";
  }
  return `at ${definition.left},${definition.top} from ${term.left},${term.top}`;
}

// How a label sits in its box: on one line cut off at the box's edge, or wrapped within it.
function fit(text: string) {
  const element = page.getByText(text, { exact: true }).element();
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
  const lines = Math.round(element.getBoundingClientRect().height / lineHeight);
  if (lines === 1 && element.scrollWidth > element.clientWidth) {
    return "one clipped line";
  }
  if (lines > 1 && element.scrollWidth <= element.clientWidth) {
    return "wrapped";
  }
  return `${lines} lines, ${element.scrollWidth}px of content in ${element.clientWidth}px`;
}

it("puts a horizontal item's value beside its label and a vertical item's value under it", async () => {
  await mount(
    <>
      <TenonDescriptions
        data={CONTACT}
        items={[
          { key: "name", label: "Name" },
          { key: "notes", label: "Notes", layout: "vertical" },
        ]}
      />
      <TenonDescriptions
        data={CONTACT}
        layout="vertical"
        items={[{ key: "role", label: "Role" }]}
      />
    </>,
  );
  expect(arrangement("Name", "Lin Mei")).toBe("beside");
  expect(arrangement("Notes", "Prefers email")).toBe("below");
  expect(arrangement("Role", "Auditor")).toBe("below");
});

it("keeps a one-line block's horizontal labels on one line, cut at their box, and wraps every other label", async () => {
  const oneLine = "Primary contact for escalations outside business hours and on public holidays";
  const vertical =
    "Secondary contact for escalations outside business hours and on public holidays";
  const fixedTrack = "Regional contact for escalations";
  const wrapping = "Team contact for escalations outside business hours and on public holidays";
  await mount(
    <>
      <TenonDescriptions
        data={CONTACT}
        labelWrap={false}
        items={[
          { key: "name", label: oneLine },
          { key: "notes", label: vertical, layout: "vertical" },
        ]}
      />
      {/* A fixed label width takes precedence over labelWrap: labels wrap in its track. */}
      <TenonDescriptions
        data={CONTACT}
        labelWrap={false}
        labelWidth="6rem"
        items={[{ key: "region", label: fixedTrack }]}
      />
      <TenonDescriptions data={CONTACT} items={[{ key: "team", label: wrapping }]} />
    </>,
  );
  expect(fit(oneLine)).toBe("one clipped line");
  expect(fit(vertical)).toBe("wrapped");
  expect(fit(fixedTrack)).toBe("wrapped");
  expect(fit(wrapping)).toBe("wrapped");
});

type User = {
  name: string;
  email: string;
  status: "active" | "pending";
  roles: string[];
  createdAt: string;
  isTwoFactorEnabled: boolean;
  balance: number;
  notes: string | null;
  ipAddress: string | null;
};

const USER: User = {
  name: "Lin Mei",
  email: "lin.mei@example.test",
  status: "pending",
  roles: ["Operations", "Auditor"],
  createdAt: "2026-03-03T09:15:00Z",
  isTwoFactorEnabled: true,
  balance: 0,
  notes: null,
  ipAddress: null,
};
const STATUS_OPTIONS = {
  active: { label: "common:actions.done" },
  pending: { label: "common:lists.loading", icon: RiTimeLine },
} satisfies EnumOptions<User["status"]>;
const ITEMS: TenonDescriptionsItem<User>[] = [
  { key: "name", label: "Name" },
  { key: "email", label: "Email", copyable: true },
  { key: "status", label: "Status", valueType: { type: "enum", options: STATUS_OPTIONS } },
  { key: "roles", label: "Roles", render: (user) => user.roles.join(" · ") },
  { key: "createdAt", label: "Created at", valueType: { type: "dateTime", timeZone: "UTC" } },
  { key: "isTwoFactorEnabled", label: "Two-factor", valueType: "boolean" },
  { key: "balance", label: "Balance", valueType: "number" },
  { key: "notes", label: "Notes", span: 3 },
];

// A block inside a container of the given width; the container's width is changed as a page
// layout would change it, and the block measures it itself.
async function mountSized(content: ReactNode, width: number) {
  const screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <div data-testid="container" style={{ width }}>
        {content}
      </div>
    </I18nextProvider>,
  );
  const container = screen.getByTestId("container").element();
  if (!(container instanceof HTMLElement)) {
    throw new Error("Expected the container");
  }
  return { screen, container };
}

function list() {
  const element = document.querySelector("dl");
  if (!element) {
    throw new Error("Expected the description list");
  }
  return element;
}

function groups() {
  return Array.from(list().children);
}

it("renders a dl of dt/dd groups whose values share the table value presentation", async () => {
  await mountSized(<TenonDescriptions data={USER} items={ITEMS} />, 448);
  const all = groups();
  expect(all).toHaveLength(ITEMS.length);
  expect(all.every((group) => group.tagName === "DIV")).toBe(true);
  expect(
    all.map((group) => Array.from(group.children, (child) => child.tagName).join(",")),
  ).toStrictEqual(Array.from({ length: ITEMS.length }, () => "DT,DD"));
  expect(
    page
      .getByRole("term")
      .elements()
      .map((term) => term.textContent),
  ).toStrictEqual(ITEMS.map((item) => item.label));
  const values = page.getByRole("definition").elements();
  expect(values[0]?.textContent).toBe("Lin Mei");
  // Values wrap rather than truncate, so they carry no hover title.
  expect(values[0]?.querySelector("[title]")).toBeNull();
  await expect.element(page.getByRole("button", { name: "Copy Email", exact: true })).toBeVisible();
  expect(values[1]?.contains(page.getByRole("button", { name: "Copy Email" }).element())).toBe(
    true,
  );
  // The enum badge and the date-time element have no role of their own.
  expect(values[2]?.querySelector('[data-slot="badge"]')?.textContent).toBe("Loading…");
  expect(values[3]?.textContent).toBe("Operations · Auditor");
  expect(values[4]?.querySelector("time")?.textContent).toBe("Mar 3, 2026, 09:15 AM");
  expect(values[5]?.textContent).toBe("Yes");
  expect(values[6]?.textContent).toBe("0");
  expect(values[7]?.textContent).toBe("—Empty");
  // The dash is shown but not read.
  expect(values[7]?.querySelector('[aria-hidden="true"]')?.textContent).toBe("—");
});

it("lets an empty override replace the dash and its announcement and keeps render for non-member keys", async () => {
  await mountSized(
    <TenonDescriptions
      data={USER}
      items={[
        { key: "ipAddress", label: "IP address", mono: true, empty: "Not recorded" },
        { key: "notes", label: "Notes", render: () => "never shown" },
        { key: "summary", label: "Summary", render: (user) => `${user.name} (${user.status})` },
        { key: "email", label: "Email", mono: true },
      ]}
    />,
    448,
  );
  const values = page.getByRole("definition").elements();
  // "Not recorded" is the whole announcement, shown as it is read.
  expect(values[0]?.textContent).toBe("Not recorded");
  await expect.element(page.getByText("Not recorded", { exact: true })).toBeVisible();
  expect(values[1]?.textContent).toBe("—Empty");
  expect(values[2]?.textContent).toBe("Lin Mei (pending)");
});

it("types value items by their data member and lets render items name any key", () => {
  const items = [
    { key: "summary", label: "Summary", render: (user) => user.name },
    // @ts-expect-error A value item's key must be a data member.
    { key: "summary", label: "Summary" },
    // @ts-expect-error A boolean member cannot use date presentation.
    { key: "isTwoFactorEnabled", label: "Two-factor", valueType: "date" },
    // @ts-expect-error Enum options must cover the member's values.
    {
      key: "status",
      label: "Status",
      valueType: { type: "enum", options: { active: { label: "common:actions.done" } } },
    },
    // @ts-expect-error A render item owns its cell, so copy and value options do not apply.
    { key: "summary", label: "Summary", copyable: true, render: (user) => user.email },
  ] satisfies TenonDescriptionsItem<User>[];
  expect(items).toHaveLength(5);
});
