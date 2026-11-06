import { RiHistoryLine, RiInformationLine, RiNotification3Line } from "@remixicon/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { useState } from "react";
import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { TenonSettingsSections } from "./tenon-settings-sections.tsx";

const mounts: string[] = [];
let router: ReturnType<typeof createSettingsRouter> | undefined;

afterEach(() => {
  router?.history.destroy();
  router = undefined;
  mounts.length = 0;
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

// The card measures its own width: 1024px is wide, 390px is below the 768px compact boundary.
async function mount(href: string, width = 1024) {
  await page.viewport(width, 800);
  router = createSettingsRouter(href);
  const instance = router;
  await instance.load();
  await render(<RouterProvider router={instance} />);
  await expect.element(nav).toBeInTheDocument();
  return instance;
}

const nav = page.getByRole("navigation", { name: "Settings sections", includeHidden: true });
// Base UI's Button gives the back link the button role; it stays a real link.
const back = page.getByRole("button", { name: "Workspace settings", exact: true });

function sectionLink(label: string) {
  return nav.getByRole("link", { name: new RegExp(`^${label}`) });
}

// The selected pane has no role or name: the element after the navigation.
function pane() {
  return nav.element().nextElementSibling;
}

function searchOf(link: Element) {
  const url = new URL(link.getAttribute("href") ?? "", "http://localhost");
  return { pathname: url.pathname, search: Object.fromEntries(url.searchParams) };
}

// The General section's own state: its mount number and the layout it was given.
function general() {
  return document.querySelector<HTMLElement>("p[data-general]");
}

it("places the navigation beside the selected section in one wide card and marks the current link", async () => {
  await mount("/settings?view=compact&section=notify");
  await expect.element(nav).toBeVisible();
  const links = nav.getByRole("link").elements();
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
  await expect.element(page.getByText("Notification settings", { exact: true })).toBeVisible();
  // Beside the navigation, not under it.
  const navBox = nav.element().getBoundingClientRect();
  const paneBox = pane()?.getBoundingClientRect();
  expect(paneBox && paneBox.left >= navBox.right && paneBox.top < navBox.bottom).toBe(true);
  expect(document.body.textContent).not.toContain("General settings");
  // Wide cards have neither the back button nor the list's descriptions.
  expect(document.body.textContent).not.toContain("Workspace settings");
  expect(document.body.textContent).not.toContain("Email and in-app messages");
});

it("shows the first section for a missing parameter when wide", async () => {
  await mount("/settings");
  await expect.element(sectionLink("General")).toHaveAttribute("aria-current", "page");
  await expect.element(page.getByText("General settings", { exact: true })).toBeVisible();
  expect(general()?.dataset.compact).toBe("false");
});

it("links each section by changing only the page's own parameter on the current route", async () => {
  const instance = await mount("/settings?view=compact&section=general");
  const notifications = sectionLink("Notifications");
  expect(searchOf(notifications.element())).toStrictEqual({
    pathname: "/settings",
    search: { view: "compact", section: "notify" },
  });
  await userEvent.click(notifications);
  await expect
    .poll(() => ({ ...instance.state.location.search }))
    .toStrictEqual({ view: "compact", section: "notify" });
  // Router's search is a null-prototype record; its own entries are what the URL carries.
  expect(instance.state.location.pathname).toBe("/settings");
  await expect.element(page.getByText("Notification settings", { exact: true })).toBeVisible();
  await expect.element(notifications).toHaveAttribute("aria-current", "page");
});

it("lists the sections alone in a compact card, with descriptions and chevrons", async () => {
  await mount("/settings?view=compact", 390);
  await expect.element(nav).toBeVisible();
  const generalLink = sectionLink("General");
  await expect.element(generalLink).toHaveTextContent("GeneralName and time zone");
  expect(generalLink.element().querySelectorAll("svg")).toHaveLength(2);
  await expect.element(generalLink).not.toHaveAttribute("aria-current");
  expect(pane()?.checkVisibility()).toBe(false);
});

it("opens a compact section at full width under a back button that clears only the parameter", async () => {
  const instance = await mount("/settings?view=compact&section=notify", 390);
  await expect.element(nav).not.toBeVisible();
  expect(pane()?.checkVisibility()).toBe(true);
  await expect.element(back).toBeVisible();
  expect(pane()?.firstElementChild).toBe(back.element());
  expect(back.element().tagName).toBe("A");
  expect(searchOf(back.element())).toStrictEqual({
    pathname: "/settings",
    search: { view: "compact" },
  });
  expect(back.element().nextElementSibling?.textContent).toBe("Notification settings");
  // At full width: the pane spans the card the navigation would share.
  const card = pane()?.parentElement?.getBoundingClientRect();
  expect(pane()?.getBoundingClientRect().width).toBe(card?.width);
  await userEvent.click(back);
  await expect
    .poll(() => ({ ...instance.state.location.search }))
    .toStrictEqual({
      view: "compact",
    });
  await expect.element(nav).toBeVisible();
});

it("passes the layout to section content and keeps that content mounted when the card narrows", async () => {
  await mount("/settings?section=general");
  await expect.poll(() => general()?.dataset.compact).toBe("false");
  const before = general();
  await page.viewport(390, 800);
  await expect.poll(() => general()?.dataset.compact).toBe("true");
  expect(general()).toBe(before);
  expect(mounts).toStrictEqual(["general"]);
  await expect.element(back).toBeVisible();
  await page.viewport(1024, 800);
  await expect.poll(() => general()?.dataset.compact).toBe("false");
  expect(general()).toBe(before);
  await expect.element(back).not.toBeInTheDocument();
});
