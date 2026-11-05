// @vitest-environment jsdom
import { RiHistoryLine, RiInformationLine, RiNotification3Line } from "@remixicon/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { TenonSettingsSections } from "./tenon-settings-sections.tsx";

const layout = { width: 1024 };
const resizeCallbacks: (() => void)[] = [];
const mounts: string[] = [];
let root: ReturnType<typeof createRoot> | undefined;
let router: ReturnType<typeof createSettingsRouter> | undefined;

beforeEach(() => {
  layout.width = 1024;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(() => callback([], this));
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, layout.width, 600),
  );
});

afterEach(async () => {
  await act(async () => root?.unmount());
  router?.history.destroy();
  root = undefined;
  router = undefined;
  resizeCallbacks.length = 0;
  mounts.length = 0;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// A section whose own state shows whether a layout change remounted it.
function GeneralSection({ isCompact }: { isCompact: boolean }) {
  const [instance] = useState(() => {
    mounts.push("general");
    return mounts.length;
  });
  return (
    <p data-general={instance} data-compact={String(isCompact)}>
      General settings
    </p>
  );
}

// A page that owns its `section` parameter beside an unrelated `view` parameter.
function createSettingsRouter(href: string) {
  const rootRoute = createRootRoute();
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    validateSearch: z.object({
      section: z.enum(["general", "notify", "activity"]).optional().catch(undefined),
      view: z.string().optional(),
    }),
    component: function SettingsPage() {
      const { section } = settingsRoute.useSearch();
      return (
        <TenonSettingsSections
          label="Settings sections"
          backLabel="Workspace settings"
          value={section}
          getLink={(key) => ({
            to: ".",
            search: (previous: Record<string, unknown>) => ({ ...previous, section: key }),
          })}
          sections={[
            {
              key: "general",
              label: "General",
              description: "Name and time zone",
              icon: RiInformationLine,
              content: ({ isCompact }) => <GeneralSection isCompact={isCompact} />,
            },
            {
              key: "notify",
              label: "Notifications",
              description: "Email and in-app messages",
              icon: RiNotification3Line,
              content: <p>Notification settings</p>,
            },
            {
              key: "activity",
              label: "Activity",
              description: "Recent changes",
              icon: RiHistoryLine,
              fill: true,
              content: <p>Activity list</p>,
            },
          ]}
        />
      );
    },
  });
  return createRouter({
    routeTree: rootRoute.addChildren([settingsRoute]),
    history: createMemoryHistory({ initialEntries: [href] }),
  });
}

async function mount(href: string) {
  router = createSettingsRouter(href);
  const instance = router;
  await instance.load();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root?.render(<RouterProvider router={instance} />));
  await vi.waitFor(() => expect(document.querySelector("nav")).not.toBeNull());
  return instance;
}

function sectionLink(label: string) {
  const link = [...document.querySelectorAll<HTMLAnchorElement>("nav a")].find((element) =>
    element.textContent?.startsWith(label),
  );
  if (!link) {
    throw new Error(`Expected the ${label} link`);
  }
  return link;
}

function searchOf(link: HTMLAnchorElement) {
  const url = new URL(link.getAttribute("href") ?? "", "http://localhost");
  return { pathname: url.pathname, search: Object.fromEntries(url.searchParams) };
}

async function resize(width: number) {
  layout.width = width;
  await act(async () => {
    for (const notify of resizeCallbacks) {
      notify();
    }
  });
}

it("places the navigation beside the selected section in one wide card and marks the current link", async () => {
  await mount("/settings?view=compact&section=notify");
  const nav = document.querySelector("nav");
  expect(nav?.getAttribute("aria-label")).toBe("Settings sections");
  expect(nav?.hasAttribute("hidden")).toBe(false);
  const links = [...document.querySelectorAll<HTMLAnchorElement>("nav a")];
  expect(links.map((link) => link.textContent)).toStrictEqual([
    "General",
    "Notifications",
    "Activity",
  ]);
  expect(links.map((link) => link.getAttribute("aria-current"))).toStrictEqual([
    null,
    "page",
    null,
  ]);
  expect(document.body.textContent).toContain("Notification settings");
  expect(document.body.textContent).not.toContain("General settings");
  // Wide cards have neither the back button nor the list's descriptions.
  expect(document.body.textContent).not.toContain("Workspace settings");
  expect(document.body.textContent).not.toContain("Email and in-app messages");
});

it("shows the first section for a missing parameter when wide", async () => {
  await mount("/settings");
  expect(sectionLink("General").getAttribute("aria-current")).toBe("page");
  expect(document.querySelector('p[data-compact="false"]')?.textContent).toBe("General settings");
});

it("links each section by changing only the page's own parameter on the current route", async () => {
  const instance = await mount("/settings?view=compact&section=general");
  expect(searchOf(sectionLink("Notifications"))).toStrictEqual({
    pathname: "/settings",
    search: { view: "compact", section: "notify" },
  });
  await act(async () => sectionLink("Notifications").click());
  await vi.waitFor(() =>
    expect(instance.state.location.search).toHaveProperty("section", "notify"),
  );
  expect(instance.state.location.pathname).toBe("/settings");
  // Router's search is a null-prototype record; its own entries are what the URL carries.
  expect({ ...instance.state.location.search }).toStrictEqual({
    view: "compact",
    section: "notify",
  });
  expect(document.body.textContent).toContain("Notification settings");
  expect(sectionLink("Notifications").getAttribute("aria-current")).toBe("page");
});

it("lists the sections alone in a compact card, with descriptions and chevrons", async () => {
  layout.width = 390;
  await mount("/settings?view=compact");
  const nav = document.querySelector("nav");
  expect(nav?.hasAttribute("hidden")).toBe(false);
  const general = sectionLink("General");
  expect(general.textContent).toBe("GeneralName and time zone");
  expect(general.querySelectorAll("svg")).toHaveLength(2);
  expect(general.getAttribute("aria-current")).toBeNull();
  expect(nav?.nextElementSibling?.hasAttribute("hidden")).toBe(true);
});

it("opens a compact section at full width under a back button that clears only the parameter", async () => {
  layout.width = 390;
  const instance = await mount("/settings?view=compact&section=notify");
  expect(document.querySelector("nav")?.hasAttribute("hidden")).toBe(true);
  const pane = document.querySelector("nav")?.nextElementSibling;
  expect(pane?.hasAttribute("hidden")).toBe(false);
  const back = pane?.firstElementChild;
  if (!(back instanceof HTMLAnchorElement)) {
    throw new Error("Expected the back link");
  }
  expect(back.textContent).toBe("Workspace settings");
  expect(searchOf(back)).toStrictEqual({ pathname: "/settings", search: { view: "compact" } });
  expect(back.nextElementSibling?.textContent).toBe("Notification settings");
  await act(async () => back.click());
  await vi.waitFor(() => expect(instance.state.location.search).not.toHaveProperty("section"));
  expect({ ...instance.state.location.search }).toStrictEqual({ view: "compact" });
  expect(document.querySelector("nav")?.hasAttribute("hidden")).toBe(false);
});

it("passes the layout to section content and keeps that content mounted when the card narrows", async () => {
  await mount("/settings?section=general");
  const before = document.querySelector("p[data-general]");
  expect(before?.getAttribute("data-compact")).toBe("false");
  await resize(390);
  const after = document.querySelector("p[data-general]");
  expect(after).toBe(before);
  expect(after?.getAttribute("data-compact")).toBe("true");
  expect(mounts).toStrictEqual(["general"]);
  expect(document.body.textContent).toContain("Workspace settings");
  await resize(1024);
  expect(document.querySelector('p[data-compact="false"]')).toBe(before);
  expect(document.body.textContent).not.toContain("Workspace settings");
});
