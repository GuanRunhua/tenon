// @vitest-environment jsdom
import { RiCloseCircleLine } from "@remixicon/react";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonTimeline } from "./tenon-timeline.tsx";
import type { TenonTimelineItem } from "./tenon-timeline.tsx";

const NOW = new Date("2026-10-21T10:40:00Z");
let root: Root | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount(element: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(<I18nextProvider i18n={createI18n()}>{element}</I18nextProvider>),
  );
  return container;
}

const EVENTS: TenonTimelineItem[] = [
  {
    key: "disabled",
    title: "Account disabled",
    content: "By Alex",
    tone: "danger",
    time: "2026-10-21T10:28:00Z",
  },
  { key: "created", title: "Account created", time: new Date("2026-10-21T07:40:00Z") },
];

it("renders items in the caller's order as an ordered list with drawn nodes and rails", async () => {
  const container = await mount(<TenonTimeline items={EVENTS} />);
  const steps = [...container.querySelectorAll("ol > li")];
  expect(steps).toHaveLength(2);
  expect(steps.map((step) => step.querySelector(".font-medium")?.textContent)).toStrictEqual([
    "Account disabled",
    "Account created",
  ]);
  // Nodes and rails are drawing only; the last item has no rail.
  const axes = steps.map((step) => step.querySelector(":scope > span"));
  expect(axes.map((axis) => axis?.getAttribute("aria-hidden"))).toStrictEqual(["true", "true"]);
  expect(axes.map((axis) => axis?.children.length)).toStrictEqual([2, 1]);
  expect(steps[0]?.textContent).toContain("By Alex");
});

it("shows a relative time with the full time on hover in the default layout", async () => {
  const container = await mount(<TenonTimeline items={EVENTS} />);
  const times = [...container.querySelectorAll("time")];
  expect(times.map((time) => time.textContent)).toStrictEqual(["12 minutes ago", "3 hours ago"]);
  expect(times[0]?.getAttribute("datetime")).toBe("2026-10-21T10:28:00.000Z");
  expect(times[0]?.getAttribute("title")).toMatch(/2026/);
});

it("speaks an item's label", async () => {
  const container = await mount(
    <TenonTimeline
      items={[
        {
          key: "action",
          label: "Action",
          title: "Disable user",
          node: <RiCloseCircleLine />,
          tone: "danger",
          rail: "dashed",
          center: true,
        },
        { key: "target", label: "Target", title: "Ada", muted: true, nodeShape: "square" },
      ]}
    />,
  );
  const [action] = container.querySelectorAll("ol > li");
  expect(action?.querySelector(":scope > div > .sr-only")?.textContent).toBe("Action");
});

it("puts an absolute time in its own column and keeps the relative time for narrow containers", async () => {
  const container = await mount(
    <TenonTimeline items={EVENTS} mode="time-column" timeWidth="9rem" />,
  );
  expect(container.querySelector("ol")?.getAttribute("style")).toContain(
    "--timeline-time-width: 9rem",
  );
  const [first] = container.querySelectorAll("ol > li");
  const column = first?.querySelector(":scope > div:first-child");
  // Month, day and 24-hour time without the year, in the browser's zone.
  expect(column?.querySelector("time")?.textContent).toMatch(/^Oct 21, \d{2}:28$/);
  const relative = first?.querySelector(":scope > div:last-child time");
  expect(relative?.textContent).toBe("12 minutes ago");
});
