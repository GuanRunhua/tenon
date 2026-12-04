import { RiCloseCircleLine } from "@remixicon/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonTimeline } from "./tenon-timeline.tsx";
import type { TenonTimelineItem } from "./tenon-timeline.tsx";

const EVENTS: TenonTimelineItem[] = [
  {
    key: "disabled",
    title: "Account disabled",
    content: "By Alex",
    tone: "error",
    time: "2026-10-21T10:28:00Z",
  },
  { key: "created", title: "Account created", time: new Date("2026-10-21T07:40:00Z") },
];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-10-21T10:40:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

function Events({
  width = "40rem",
  ...props
}: Parameters<typeof TenonTimeline>[0] & { width?: string }) {
  return (
    <I18nextProvider i18n={createI18n()}>
      <div style={{ width }}>
        <TenonTimeline {...props} />
      </div>
    </I18nextProvider>
  );
}

// The drawn node and rail of a step: decoration outside the accessibility tree, so no locator
// reaches it.
function axis(step: Element) {
  const element = step.querySelector(":scope > span");
  if (!(element instanceof HTMLElement)) {
    throw new Error("Missing timeline axis");
  }
  return element;
}

it("renders items in the caller's order as an ordered list with drawn nodes and rails", async () => {
  await render(<Events items={EVENTS} />);
  const list = page.getByRole("list");
  await expect.element(list).toBeVisible();
  expect(list.element().tagName).toBe("OL");
  const steps = page.getByRole("listitem");
  expect(steps.elements()).toHaveLength(2);
  await expect.element(steps.nth(0)).toMatchTextContent(/^Account disabled12 minutes agoBy Alex$/);
  await expect.element(steps.nth(1)).toMatchTextContent(/^Account created3 hours ago$/);
  // Nodes and rails are drawing only; the last item has no rail.
  const axes = steps.elements().map(axis);
  expect(axes.map((element) => element.getAttribute("aria-hidden"))).toStrictEqual([
    "true",
    "true",
  ]);
  expect(axes.map((element) => element.children.length)).toStrictEqual([2, 1]);
  // The first rail fills the space down to the next node.
  expect(axes[0]?.children[1]?.getBoundingClientRect().height).toBeGreaterThanOrEqual(12);
});

it("shows a relative time with the full time on hover in the default layout", async () => {
  await render(<Events items={EVENTS} />);
  const first = page.getByText("12 minutes ago", { exact: true });
  await expect.element(first).toBeVisible();
  await expect.element(page.getByText("3 hours ago", { exact: true })).toBeVisible();
  expect(first.element().tagName).toBe("TIME");
  await expect.element(first).toHaveAttribute("datetime", "2026-10-21T10:28:00.000Z");
  await expect.element(first).toHaveAttribute("title", expect.stringMatching(/2026/));
});

it("lets a title without a time fill the row and keeps a timed title to its text", async () => {
  await render(
    <Events
      items={[
        { key: "timed", title: "Timed", time: "2026-10-21T10:28:00Z" },
        { key: "untimed", title: <span className="block w-full">Untimed</span> },
      ]}
    />,
  );
  const timed = page.getByText("Timed", { exact: true });
  await expect.element(timed).toBeVisible();
  const untimed = page.getByText("Untimed", { exact: true }).element();
  const body = untimed.closest("li")?.lastElementChild?.getBoundingClientRect();
  expect(untimed.getBoundingClientRect().width).toBe(body?.width);
  expect(timed.element().getBoundingClientRect().width).toBeLessThan(body?.width ?? 0);
});

it("speaks an item's label before its title without drawing it", async () => {
  await render(
    <Events
      items={[
        {
          key: "action",
          label: "Action",
          title: "Disable user",
          node: <RiCloseCircleLine />,
          tone: "error",
          rail: "dashed",
          center: true,
        },
        { key: "target", label: "Target", title: "Ada", muted: true, nodeShape: "square" },
      ]}
    />,
  );
  const action = page.getByRole("listitem").nth(0);
  await expect.element(action).toMatchTextContent(/^ActionDisable user$/);
  const label = action.getByText("Action", { exact: true });
  await expect.element(label).toBeInTheDocument();
  // Visually hidden: it occupies at most one clipped pixel.
  const box = label.element().getBoundingClientRect();
  expect(box.width).toBeLessThanOrEqual(1);
  expect(box.height).toBeLessThanOrEqual(1);
});

it("puts the absolute time in its own column, and the relative time in a narrow container", async () => {
  const screen = await render(<Events items={EVENTS} mode="time-column" timeWidth="9rem" />);
  const title = page.getByText("Account disabled", { exact: true });
  // Month, day and 24-hour time without the year, in the browser's zone.
  const absolute = page.getByText(/^Oct 21, \d{2}:28$/);
  const relative = page.getByText("12 minutes ago", { exact: true });
  await expect.element(absolute).toBeVisible();
  await expect.element(relative).not.toBeVisible();
  // The column sits before the title, on its line, and is as wide as timeWidth (9rem at the 16px
  // root).
  const step = page.getByRole("listitem").nth(0).element();
  expect(getComputedStyle(step).gridTemplateColumns.split(" ")[0]).toBe("144px");
  const column = absolute.element().getBoundingClientRect();
  const heading = title.element().getBoundingClientRect();
  expect(column.right).toBeLessThanOrEqual(heading.left);
  expect(column.top).toBeLessThan(heading.bottom);
  await screen.rerender(
    <Events width="20rem" items={EVENTS} mode="time-column" timeWidth="9rem" />,
  );
  await expect.element(absolute).not.toBeVisible();
  await expect.element(relative).toBeVisible();
});
