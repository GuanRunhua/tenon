import { RiTimeLine } from "@remixicon/react";
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { EnumOptions } from "#/routes/_app/-components/tenon-table/tenon-table.tsx";

import { TableValue } from "./table-value.tsx";

let root: Root | undefined;
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("uses one enum map for translated labels, hidden icons and neutral/positive/warning/danger tones", async () => {
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const options = {
    ready: { label: "common:actions.done" },
    queued: { label: "common:lists.loading", icon: RiTimeLine, tone: "warning" },
    good: { label: "common:actions.done", tone: "positive" },
    bad: { label: "common:actions.cancel", icon: RiTimeLine, tone: "danger" },
  } satisfies EnumOptions<"ready" | "queued" | "good" | "bad">;
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        {["ready", "queued", "good", "bad", "surprise"].map((value) => (
          <TableValue key={value} value={value} valueType={{ type: "enum", options }} />
        ))}
      </I18nextProvider>,
    ),
  );
  const badges = container.querySelectorAll('[data-slot="badge"]');
  expect(badges).toHaveLength(5);
  expect(badges[0]?.textContent).toBe("Done");
  expect(badges[1]?.classList.contains("text-warning-strong")).toBe(true);
  expect(badges[2]?.classList.contains("text-success-strong")).toBe(true);
  expect(badges[3]?.classList.contains("text-destructive-strong")).toBe(true);
  expect(badges[4]?.textContent).toBe("surprise");
  expect(badges[4]?.getAttribute("data-variant")).toBe("secondary");
  expect(container.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
  expect(
    Array.from(badges, (badge) => badge.classList.contains("rounded-[min(6px,var(--radius))]")),
  ).toStrictEqual([true, true, true, true, true]);
});

it("renders prototype-name strings as unmapped neutral values while retaining an explicit own entry", async () => {
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const options = { ready: { label: "common:actions.done" } } satisfies EnumOptions<"ready">;
  const ownOptions = {
    constructor: { label: "common:actions.done" },
  } satisfies EnumOptions<"constructor">;
  const unknown = ["toString", "__proto__", "constructor", "hasOwnProperty"];
  expect(unknown).toHaveLength(4);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        {unknown.map((value) => (
          <TableValue key={value} value={value} valueType={{ type: "enum", options }} />
        ))}
        <TableValue value="constructor" valueType={{ type: "enum", options: ownOptions }} />
      </I18nextProvider>,
    ),
  );
  const badges = container.querySelectorAll('[data-slot="badge"]');
  expect(Array.from(badges, (badge) => badge.textContent)).toStrictEqual([...unknown, "Done"]);
  expect(Array.from(badges, (badge) => badge.getAttribute("data-variant"))).toStrictEqual(
    Array(5).fill("secondary"),
  );
});

it("renders readable dates and exact numbers while unreadable values remain plain", async () => {
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <TableValue
          value="2026-10-02T13:40:54.766Z"
          valueType={{ type: "dateTime", timeZone: "UTC" }}
        />
        <TableValue value="2026-10-02" valueType="date" />
        <TableValue value="12345678901234567890.12" valueType="number" />
        <TableValue
          value="123450"
          valueType={{ type: "money", currency: (row) => row.currency, unit: "minor" }}
          row={{ currency: "AUD" }}
        />
        <TableValue value="unreadable" valueType="date" />
        <TableValue value="1e3" valueType={{ type: "money", currency: "AUD" }} />
        <TableValue value={new Date(NaN)} valueType="date" />
        <TableValue value={{ unreadable: "raw" }} valueType="date" />
      </I18nextProvider>,
    ),
  );
  const times = container.querySelectorAll("time");
  expect(times).toHaveLength(2);
  expect(times[0]?.getAttribute("datetime")).toBe("2026-10-02T13:40:54.766Z");
  expect(times[0]?.textContent).toBe("Oct 2, 2026, 01:40 PM");
  expect(times[0]?.classList.contains("text-muted-foreground")).toBe(true);
  expect(times[1]?.getAttribute("datetime")).toBe("2026-10-02");
  expect(container.querySelectorAll(".tabular-nums")).toHaveLength(4);
  expect(container.textContent).toContain("12,345,678,901,234,567,890.12A$1,234.50unreadable1e3");
  expect(container.querySelector('span[title="Invalid Date"]')?.textContent).toBe("Invalid Date");
  expect(container.querySelector(".sr-only")).toBeNull();
  expect(container.lastElementChild?.textContent).toBe('{"unreadable":"raw"}');
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  expect(times[0]?.textContent).toBe("2026年10月2日 13:40");
  expect(container.textContent).toContain("AU$1,234.50");
});

it("announces empty values with a replaceable placeholder while retaining zero", async () => {
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <TableValue value={null} />
        <TableValue value={undefined} />
        <TableValue value="" />
        <TableValue
          value={null}
          empty={
            <em>
              <a href="/unpaid">Unpaid</a>
            </em>
          }
        />
        <TableValue value={0} valueType="number" />
      </I18nextProvider>,
    ),
  );
  expect(container.querySelectorAll(".sr-only")).toHaveLength(4);
  expect(
    Array.from(container.querySelectorAll(".sr-only"), (node) => node.textContent),
  ).toStrictEqual(["Empty", "Empty", "Empty", "Empty"]);
  expect(container.querySelector("[aria-hidden]")?.textContent).toBe("—");
  expect(container.querySelector("em")?.textContent).toBe("Unpaid");
  const link = container.querySelector("a");
  expect(link?.closest('[aria-hidden="true"]')).toBeNull();
  await act(async () => link?.focus());
  expect(document.activeElement).toBe(link);
  expect(container.lastElementChild?.textContent).toBe("0");
});
