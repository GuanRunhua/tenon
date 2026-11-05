import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonTimeline } from "./tenon-timeline.tsx";

afterEach(() => {
  vi.useRealTimers();
});

function Events({ width }: { width: string }) {
  return (
    <I18nextProvider i18n={createI18n()}>
      <div style={{ width }}>
        <TenonTimeline
          items={[{ key: "disabled", title: "Account disabled", time: "2026-10-21T10:28:00Z" }]}
          mode="time-column"
        />
      </div>
    </I18nextProvider>
  );
}

it("puts the absolute time in its own column, and the relative time in a narrow container", async () => {
  vi.useFakeTimers({ now: new Date("2026-10-21T10:40:00Z"), toFake: ["Date"] });
  const screen = await render(<Events width="40rem" />);
  const title = page.getByText("Account disabled", { exact: true });
  // Month, day and 24-hour time without the year, in the browser's zone.
  const absolute = page.getByText(/^Oct 21, \d{2}:28$/);
  const relative = page.getByText("12 minutes ago", { exact: true });
  await expect.element(absolute).toBeVisible();
  await expect.element(relative).not.toBeVisible();
  // The column sits before the title, on its line.
  const column = absolute.element().getBoundingClientRect();
  const heading = title.element().getBoundingClientRect();
  expect(column.right).toBeLessThanOrEqual(heading.left);
  expect(column.top).toBeLessThan(heading.bottom);
  await screen.rerender(<Events width="20rem" />);
  await expect.element(absolute).not.toBeVisible();
  await expect.element(relative).toBeVisible();
});
