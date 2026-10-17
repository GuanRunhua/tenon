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
  // jsdom has no clipboard; tests that need one define it.
  Reflect.deleteProperty(navigator, "clipboard");
  vi.useRealTimers();
  vi.unstubAllEnvs();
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
  expect(badges[1]?.classList.contains("text-warning")).toBe(true);
  expect(badges[2]?.classList.contains("text-success")).toBe(true);
  expect(badges[3]?.classList.contains("text-destructive")).toBe(true);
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

it("announces empty values unless an override speaks for itself, while retaining zero", async () => {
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
  expect(
    Array.from(container.querySelectorAll(".sr-only"), (node) => node.textContent),
  ).toStrictEqual(["Empty", "Empty", "Empty"]);
  expect(container.querySelector("[aria-hidden]")?.textContent).toBe("—");
  // The override is the whole value: no generic "Empty" is read beside it.
  expect(container.querySelector("em")?.textContent).toBe("Unpaid");
  expect(container.querySelector("em")?.nextSibling?.textContent).toBe("0");
  const link = container.querySelector("a");
  expect(link?.closest('[aria-hidden="true"]')).toBeNull();
  await act(async () => link?.focus());
  expect(document.activeElement).toBe(link);
  expect(container.lastElementChild?.textContent).toBe("0");
});

it("reads booleans as yes/no unless true/false options declare enum badges", async () => {
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const options = {
    true: { label: "common:actions.done", icon: RiTimeLine, tone: "positive" },
    false: { label: "common:actions.cancel", tone: "warning" },
  } satisfies EnumOptions<"true" | "false">;
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <div>
          <TableValue value={true} valueType="boolean" />
        </div>
        <div>
          <TableValue value={false} valueType={{ type: "boolean" }} />
        </div>
        <div>
          <TableValue value={true} valueType={{ type: "boolean", options }} />
        </div>
        <div>
          <TableValue value={false} valueType={{ type: "boolean", options }} />
        </div>
        <div>
          <TableValue value={null} valueType={{ type: "boolean", options }} />
        </div>
      </I18nextProvider>,
    ),
  );
  const values = Array.from(container.children);
  expect(values.map((value) => value.textContent)).toStrictEqual([
    "Yes",
    "No",
    "Done",
    "Cancel",
    "—Empty",
  ]);
  expect(values[0]?.querySelector('[data-slot="badge"]')).toBeNull();
  const verified = values[2]?.querySelector('[data-slot="badge"]');
  expect(verified?.classList.contains("text-success")).toBe(true);
  expect(verified?.classList.contains("rounded-[min(6px,var(--radius))]")).toBe(true);
  expect(verified?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  const unverified = values[3]?.querySelector('[data-slot="badge"]');
  expect(unverified?.classList.contains("text-warning")).toBe(true);
  expect(unverified?.querySelector("svg")).toBeNull();
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  expect(values.slice(0, 2).map((value) => value.textContent)).toStrictEqual(["是", "否"]);
});

it("sets mono text without changing its truncation or hover title", async () => {
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <TableValue value="019a17e4-3c4b-7000-8000-000000000010" mono />
        <TableValue value="Plain" />
      </I18nextProvider>,
    ),
  );
  const [mono, plain] = container.querySelectorAll("span");
  expect(mono?.classList.contains("font-mono")).toBe(true);
  expect(mono?.classList.contains("truncate")).toBe(true);
  expect(mono?.getAttribute("title")).toBe("019a17e4-3c4b-7000-8000-000000000010");
  expect(plain?.classList.contains("font-mono")).toBe(false);
});

it("adds a copy button beside non-empty copyable values, opening any manual copy beneath the row", async () => {
  const i18n = createI18n();
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <div>
          <TableValue value="req_01JAB2" copyable label="Request ID" mono />
        </div>
        <div>
          <TableValue value={null} copyable label="IP address" />
        </div>
        <div>
          <TableValue
            value={new Date("2026-10-16T00:30:00Z")}
            valueType="dateTime"
            copyable
            label="Created at"
          />
        </div>
      </I18nextProvider>,
    ),
  );
  const [id, empty, date] = Array.from(container.children);
  const idButton = id?.querySelector("button");
  expect(idButton?.getAttribute("aria-label")).toBe("Copy Request ID");
  expect(id?.querySelector(".font-mono")?.textContent).toBe("req_01JAB2");
  expect(empty?.querySelector("button")).toBeNull();
  expect(empty?.textContent).toBe("—Empty");
  await act(async () => date?.querySelector("button")?.click());
  expect(writeText).toHaveBeenLastCalledWith("2026-10-16T00:30:00.000Z");
  writeText.mockRejectedValue(new Error("Denied"));
  await act(async () => idButton?.click());
  const textarea = id?.querySelector("textarea");
  expect(textarea?.value).toBe("req_01JAB2");
  // The value and its button stay on their own line, the button beside a wrapped value's first
  // line; the manual copy opens below them.
  const valueRow = idButton?.parentElement?.closest(".flex");
  expect(valueRow?.classList.contains("items-start")).toBe(true);
  expect(valueRow?.contains(textarea ?? null)).toBe(false);
});

it("shows and copies unreadable copyable dates as their raw text", async () => {
  const i18n = createI18n();
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <div>
          <TableValue value={new Date(NaN)} valueType="dateTime" copyable label="Created at" />
        </div>
        <div>
          <TableValue value="not a date" valueType="date" copyable label="Expires at" />
        </div>
      </I18nextProvider>,
    ),
  );
  const [invalid, unparsable] = Array.from(container.children);
  expect(invalid?.querySelector("time")).toBeNull();
  expect(invalid?.querySelector("span")?.textContent).toBe("Invalid Date");
  await act(async () => invalid?.querySelector("button")?.click());
  expect(writeText).toHaveBeenLastCalledWith("Invalid Date");
  expect(unparsable?.querySelector("time")).toBeNull();
  expect(unparsable?.querySelector("span")?.textContent).toBe("not a date");
  await act(async () => unparsable?.querySelector("button")?.click());
  expect(writeText).toHaveBeenLastCalledWith("not a date");
});

it("wraps default text without truncation or a hover title when truncation is off", async () => {
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <TableValue value="A long recorded user agent" truncate={false} mono />
      </I18nextProvider>,
    ),
  );
  const text = container.querySelector("span");
  expect(text?.textContent).toBe("A long recorded user agent");
  expect(text?.classList.contains("truncate")).toBe(false);
  expect(text?.classList.contains("font-mono")).toBe(true);
  expect(text?.hasAttribute("title")).toBe(false);
});

it("words relative dates on the minute clock, pausing while hidden, with the full value on hover", async () => {
  const i18n = createI18n();
  vi.stubEnv("TZ", "UTC");
  vi.useFakeTimers({ now: new Date("2026-10-16T00:30:00Z") });
  let visibility: DocumentVisibilityState = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  const listen = vi.spyOn(document, "addEventListener");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <TableValue
          value="2026-10-16T00:29:40Z"
          valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
        />
        <TableValue
          value="2026-10-15T00:00:00Z"
          valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
        />
        <TableValue
          value={new Date("2026-10-09T00:30:00Z")}
          valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
        />
        <TableValue
          value="2026-10-13T00:30:00Z"
          valueType={{ type: "date", timeZone: "UTC", relative: { cutoffDays: 3 } }}
        />
        <TableValue value="2026-10-15" valueType={{ type: "date", relative: true }} />
        <TableValue
          value="2026-10-15T00:00:00Z"
          valueType={{ type: "dateTime", timeZone: "UTC" }}
        />
      </I18nextProvider>,
    ),
  );
  const times = Array.from(container.querySelectorAll("time"));
  expect(times.map((time) => time.textContent)).toStrictEqual([
    "just now",
    "yesterday",
    "Oct 9, 2026",
    "Oct 13, 2026",
    "Oct 15, 2026",
    "Oct 15, 2026, 12:00 AM",
  ]);
  expect(times[0]?.getAttribute("datetime")).toBe("2026-10-16T00:29:40.000Z");
  expect(times[0]?.getAttribute("title")).toBe("Oct 16, 2026, 12:29:40 AM");
  expect(times[2]?.getAttribute("title")).toBe("Oct 9, 2026, 12:30:00 AM");
  expect(times[4]?.getAttribute("datetime")).toBe("2026-10-15");
  expect(times.map((time) => time.hasAttribute("title"))).toStrictEqual([
    true,
    true,
    true,
    true,
    false,
    false,
  ]);
  expect(times.every((time) => time.classList.contains("text-muted-foreground"))).toBe(true);
  // The four relative values share one clock: one listener and one timer.
  expect(listen.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(1);
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(times[0]?.textContent).toBe("1 minute ago");
  await act(async () => {
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await act(async () => vi.advanceTimersByTimeAsync(5 * 60_000));
  expect(times[0]?.textContent).toBe("1 minute ago");
  await act(async () => {
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(times[0]?.textContent).toBe("6 minutes ago");
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  expect(times.slice(0, 5).map((time) => time.textContent)).toStrictEqual([
    "6分钟前",
    "昨天",
    "2026年10月9日",
    "2026年10月13日",
    "2026年10月15日",
  ]);
  expect(times[0]?.getAttribute("title")).toBe("2026年10月16日 00:29:40");
});

it("measures relative dates from the browser clock rather than the start of its minute", async () => {
  const i18n = createI18n();
  vi.useFakeTimers({ now: new Date("2026-10-16T00:45:30Z") });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <TableValue
          value="2026-10-16T00:00:20Z"
          valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
        />
        <TableValue
          value="2026-10-16T00:44:50Z"
          valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
        />
      </I18nextProvider>,
    ),
  );
  // 45:10 and 0:40 old at 00:45:30; measured from 00:45:00 the first would read 44 minutes.
  const times = Array.from(container.querySelectorAll("time"));
  expect(times.map((time) => time.textContent)).toStrictEqual(["45 minutes ago", "just now"]);
  // The next minute tick re-renders with the clock then: 45:40 and 1:10 old.
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(times.map((time) => time.textContent)).toStrictEqual(["45 minutes ago", "1 minute ago"]);
});
