import { RiTimeLine } from "@remixicon/react";
import type { i18n as I18n } from "i18next";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonValue } from "./tenon-value.tsx";
import type { EnumOptions } from "./types/tenon-value.types.ts";

afterEach(async () => {
  vi.useRealTimers();
  await cdp().send("Emulation.setTimezoneOverride", { timezoneId: "" });
});

function mount(children: ReactNode, i18n: I18n = createI18n()) {
  return render(<I18nextProvider i18n={i18n}>{children}</I18nextProvider>);
}

function text(value: string) {
  return page.getByText(value, { exact: true });
}

// Badges have no role; their slot marks them.
function badges(container: ParentNode) {
  return Array.from(container.querySelectorAll('[data-slot="badge"]'));
}

// Every `time` element of the mount, in document order.
function times(container: HTMLElement) {
  return Array.from(container.querySelectorAll("time"));
}

// Lets React's scheduler render any update a timer queued; the fake clock only covers timeouts
// and Date, so frames still run.
async function nextFrames() {
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
}

// How text sits in its box: on one line cut off at the box's edge, or wrapped within it.
function fit(value: string) {
  const element = text(value).element();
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

it("cuts default text to one line at its box's edge and wraps it when truncation is off", async () => {
  const cut = "Quarterly reconciliation notes for the northern warehouse and its suppliers";
  const wrapped = "Quarterly reconciliation notes for the southern warehouse and its suppliers";
  await mount(
    <>
      <div style={{ width: "10rem" }}>
        <TenonValue value={cut} />
      </div>
      <div style={{ width: "10rem" }}>
        <TenonValue value={wrapped} truncate={false} />
      </div>
    </>,
  );
  expect(fit(cut)).toBe("one clipped line");
  expect(fit(wrapped)).toBe("wrapped");
});

it("uses one enum map for translated labels and hidden icons, showing an unknown value as is", async () => {
  const options = {
    ready: { label: "common:actions.done" },
    queued: { label: "common:lists.loading", icon: RiTimeLine, tone: "warning" },
    good: { label: "common:actions.done", tone: "success" },
    bad: { label: "common:actions.cancel", icon: RiTimeLine, tone: "error" },
  } satisfies EnumOptions<"ready" | "queued" | "good" | "bad">;
  const screen = await mount(
    ["ready", "queued", "good", "bad", "surprise"].map((value) => (
      <TenonValue key={value} value={value} valueType={{ type: "enum", options }} />
    )),
  );
  const all = badges(screen.container);
  expect(all).toHaveLength(5);
  expect(all[0]?.textContent).toBe("Done");
  expect(all[4]?.textContent).toBe("surprise");
  // Each tone takes Badge's status variant; neutral and unknown values stay secondary.
  expect(all.map((badge) => badge.getAttribute("data-variant"))).toStrictEqual([
    "secondary",
    "warning",
    "success",
    "destructive",
    "secondary",
  ]);
  // A coloured option without its own icon shows its tone's (D-810); icons stay out of the
  // accessibility tree, which no locator reaches.
  expect(
    all.map((badge) => badge.querySelectorAll('svg[aria-hidden="true"]').length),
  ).toStrictEqual([0, 1, 1, 1, 0]);
  expect(screen.container.querySelectorAll("svg")).toHaveLength(3);
});

it("ends a badge too wide for its box with an ellipsis, with the full label on hover", async () => {
  const label = "Outcome unknown (send interrupted)";
  const screen = await mount(
    <div style={{ width: "6rem" }}>
      <TenonValue
        value={label}
        valueType={{ type: "enum", options: { ready: { label: "common:actions.done" } } }}
      />
    </div>,
  );
  const [badge] = badges(screen.container);
  const element = text(label).element();
  expect(badge?.getBoundingClientRect().width).toBeLessThanOrEqual(96);
  expect(getComputedStyle(element).textOverflow).toBe("ellipsis");
  expect(element.scrollWidth).toBeGreaterThan(element.clientWidth);
  expect(badge?.getAttribute("title")).toBe(label);
});

it("renders prototype-name strings as unmapped neutral values while retaining an explicit own entry", async () => {
  const options = { ready: { label: "common:actions.done" } } satisfies EnumOptions<"ready">;
  const ownOptions = {
    constructor: { label: "common:actions.done" },
  } satisfies EnumOptions<"constructor">;
  const unknown = ["toString", "__proto__", "constructor", "hasOwnProperty"];
  expect(unknown).toHaveLength(4);
  const screen = await mount(
    <>
      {unknown.map((value) => (
        <TenonValue key={value} value={value} valueType={{ type: "enum", options }} />
      ))}
      <TenonValue value="constructor" valueType={{ type: "enum", options: ownOptions }} />
    </>,
  );
  const all = badges(screen.container);
  expect(all.map((badge) => badge.textContent)).toStrictEqual([...unknown, "Done"]);
  expect(all.map((badge) => badge.getAttribute("data-variant"))).toStrictEqual(
    Array(5).fill("secondary"),
  );
});

it("renders readable dates and exact numbers while unreadable values remain plain", async () => {
  const i18n = createI18n();
  const screen = await mount(
    <>
      <TenonValue
        value="2026-10-02T13:40:54.766Z"
        valueType={{ type: "dateTime", timeZone: "UTC" }}
      />
      <TenonValue value="2026-10-02" valueType="date" />
      <TenonValue value="12345678901234567890.12" valueType="number" />
      <TenonValue
        value="123450"
        valueType={{ type: "money", currency: (row) => row.currency, unit: "minor" }}
        row={{ currency: "AUD" }}
      />
      <TenonValue value="unreadable" valueType="date" />
      <TenonValue value="1e3" valueType={{ type: "money", currency: "AUD" }} />
      <TenonValue value={new Date(NaN)} valueType="date" />
      <TenonValue value={{ unreadable: "raw" }} valueType="date" />
    </>,
    i18n,
  );
  const [instant, day] = times(screen.container);
  expect(times(screen.container)).toHaveLength(2);
  expect(instant?.getAttribute("datetime")).toBe("2026-10-02T13:40:54.766Z");
  expect(instant?.textContent).toBe("Oct 2, 2026, 01:40 PM");
  expect(day?.getAttribute("datetime")).toBe("2026-10-02");
  await expect
    .element(screen.locator)
    .toHaveTextContent(
      'Oct 2, 2026, 01:40 PMOct 2, 202612,345,678,901,234,567,890.12A$1,234.50unreadable1e3Invalid Date{"unreadable":"raw"}',
    );
  await expect.element(text("Invalid Date")).toHaveAttribute("title", "Invalid Date");
  await expect.element(text("Empty")).not.toBeInTheDocument();
  expect(screen.container.lastElementChild?.textContent).toBe('{"unreadable":"raw"}');
  await i18n.changeLanguage("zh-CN");
  await expect.poll(() => instant?.textContent).toBe("2026年10月2日 13:40");
  await expect.element(screen.locator).toMatchTextContent("AU$1,234.50");
});

it("announces empty values unless an override speaks for itself, while retaining zero", async () => {
  const screen = await mount(
    <>
      <TenonValue value={null} />
      <TenonValue value={undefined} />
      <TenonValue value="" />
      <TenonValue
        value={null}
        empty={
          <em>
            <a href="/unpaid">Unpaid</a>
          </em>
        }
      />
      <TenonValue value={0} valueType="number" />
    </>,
  );
  // The override is the whole value: no generic "Empty" is read beside it.
  await expect.element(screen.locator).toHaveTextContent("—Empty—Empty—EmptyUnpaid0");
  const announcements = text("Empty").elements();
  expect(announcements).toHaveLength(3);
  // Each announcement is read but takes no visible space.
  for (const announcement of announcements) {
    const box = announcement.getBoundingClientRect();
    expect([box.width <= 1, box.height <= 1]).toStrictEqual([true, true]);
  }
  const dashes = text("—").elements();
  expect(dashes.map((dash) => dash.getAttribute("aria-hidden"))).toStrictEqual([
    "true",
    "true",
    "true",
  ]);
  // The override's link stays in the accessibility tree and takes focus.
  const link = page.getByRole("link", { name: "Unpaid" });
  link.element().focus();
  await expect.element(link).toHaveFocus();
  expect(screen.container.lastElementChild?.textContent).toBe("0");
});

it("reads booleans as yes/no unless true/false options declare enum badges", async () => {
  const i18n = createI18n();
  const options = {
    true: { label: "common:actions.done", icon: RiTimeLine, tone: "success" },
    false: { label: "common:actions.cancel", tone: "warning" },
  } satisfies EnumOptions<"true" | "false">;
  const screen = await mount(
    <>
      <div>
        <TenonValue value={true} valueType="boolean" />
      </div>
      <div>
        <TenonValue value={false} valueType={{ type: "boolean" }} />
      </div>
      <div>
        <TenonValue value={true} valueType={{ type: "boolean", options }} />
      </div>
      <div>
        <TenonValue value={false} valueType={{ type: "boolean", options }} />
      </div>
      <div>
        <TenonValue value={null} valueType={{ type: "boolean", options }} />
      </div>
    </>,
    i18n,
  );
  const values = Array.from(screen.container.children);
  expect(values.map((value) => value.textContent)).toStrictEqual([
    "Yes",
    "No",
    "Done",
    "Cancel",
    "—Empty",
  ]);
  // Plain booleans hold no badge anywhere in their value.
  expect(values.slice(0, 2).map((value) => badges(value).length)).toStrictEqual([0, 0]);
  // The label sits in the badge's own ellipsis span.
  const [done, cancel] = values.slice(2, 4).map((value) => badges(value)[0]);
  expect(done?.textContent).toBe("Done");
  expect(cancel?.textContent).toBe("Cancel");
  expect(done?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  // A coloured option without its own icon shows its tone's (D-810).
  expect(cancel?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  await i18n.changeLanguage("zh-CN");
  await expect
    .poll(() => values.slice(0, 2).map((value) => value.textContent))
    .toStrictEqual(["是", "否"]);
});

it("keeps a truncated mono value's hover title in a monospace face", async () => {
  await mount(
    <>
      <TenonValue value="019a17e4-3c4b-7000-8000-000000000010" mono />
      <TenonValue value="Plain" />
    </>,
  );
  const mono = text("019a17e4-3c4b-7000-8000-000000000010");
  await expect.element(mono).toHaveAttribute("title", "019a17e4-3c4b-7000-8000-000000000010");
  expect(getComputedStyle(mono.element()).fontFamily).toMatch(/mono/i);
  expect(getComputedStyle(text("Plain").element()).fontFamily).not.toMatch(/mono/i);
});

// The test page has no clipboard permission, so a real write is denied; a success stubs the
// platform's answer.
it("adds a copy button beside non-empty copyable values, opening any manual copy beneath the row", async () => {
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const screen = await mount(
    <>
      <div>
        <TenonValue value="req_01JAB2" copyable label="Request ID" mono />
      </div>
      <div>
        <TenonValue value={null} copyable label="IP address" />
      </div>
      <div>
        <TenonValue
          value={new Date("2026-10-16T00:30:00Z")}
          valueType="dateTime"
          copyable
          label="Created at"
        />
      </div>
    </>,
  );
  const empty = screen.container.children[1];
  const idButton = page.getByRole("button", { name: "Copy Request ID" });
  await expect.element(idButton).toBeInTheDocument();
  expect(page.getByRole("button").elements()).toHaveLength(2);
  await expect
    .element(page.getByRole("button", { name: "Copy IP address" }))
    .not.toBeInTheDocument();
  expect(empty?.textContent).toBe("—Empty");
  // Kept before the manual copy repeats the value.
  const idValue = text("req_01JAB2").element();
  expect(getComputedStyle(idValue).fontFamily).toMatch(/mono/i);
  await userEvent.click(page.getByRole("button", { name: "Copy Created at" }));
  await expect.poll(() => writeText.mock.lastCall).toStrictEqual(["2026-10-16T00:30:00.000Z"]);
  writeText.mockRejectedValue(new Error("Denied"));
  await userEvent.click(idButton);
  const textarea = page.getByRole("textbox", { name: "Request ID" });
  await expect.element(textarea).toHaveValue("req_01JAB2");
  // The manual copy, its hint first, opens below the value and its button, outside their row.
  const hint = document.getElementById(textarea.element().getAttribute("aria-describedby") ?? "");
  expect(hint?.textContent).toBe(
    "Couldn't copy automatically. The text below is selected — press ⌘C or Ctrl+C.",
  );
  const top = hint?.getBoundingClientRect().top ?? 0;
  const rowBottom = Math.max(
    idButton.element().getBoundingClientRect().bottom,
    idValue.getBoundingClientRect().bottom,
  );
  expect(top).toBeGreaterThanOrEqual(rowBottom);
});

it("shows and copies unreadable copyable dates as their raw text", async () => {
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const screen = await mount(
    <>
      <TenonValue value={new Date(NaN)} valueType="dateTime" copyable label="Created at" />
      <TenonValue value="not a date" valueType="date" copyable label="Expires at" />
    </>,
  );
  expect(times(screen.container)).toHaveLength(0);
  await expect.element(text("Invalid Date")).toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Copy Created at" }));
  await expect.poll(() => writeText.mock.lastCall).toStrictEqual(["Invalid Date"]);
  await expect.element(text("not a date")).toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Copy Expires at" }));
  await expect.poll(() => writeText.mock.lastCall).toStrictEqual(["not a date"]);
});

it("drops the hover title when truncation is off", async () => {
  await mount(<TenonValue value="A long recorded user agent" truncate={false} mono />);
  const value = text("A long recorded user agent");
  await expect.element(value).toBeInTheDocument();
  await expect.element(value).not.toHaveAttribute("title");
});

// Headless Chromium keeps the test page visible, so the page's visibility is set through its
// getter and the browser's visibility event is sent to the page.
it("words relative dates on the minute clock, pausing while hidden, with the full value on hover", async () => {
  const i18n = createI18n();
  await cdp().send("Emulation.setTimezoneOverride", { timezoneId: "UTC" });
  vi.useFakeTimers({
    now: new Date("2026-10-16T00:30:00Z"),
    toFake: ["setTimeout", "clearTimeout", "Date"],
  });
  let visibility: DocumentVisibilityState = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  const listen = vi.spyOn(document, "addEventListener");
  const baseline = vi.getTimerCount();
  const screen = await mount(
    <>
      <TenonValue
        value="2026-10-16T00:29:40Z"
        valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
      />
      <TenonValue
        value="2026-10-15T00:00:00Z"
        valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
      />
      <TenonValue
        value={new Date("2026-10-09T00:30:00Z")}
        valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
      />
      <TenonValue
        value="2026-10-13T00:30:00Z"
        valueType={{ type: "date", timeZone: "UTC", relative: { cutoffDays: 3 } }}
      />
      <TenonValue value="2026-10-15" valueType={{ type: "date", relative: true }} />
      <TenonValue value="2026-10-15T00:00:00Z" valueType={{ type: "dateTime", timeZone: "UTC" }} />
    </>,
    i18n,
  );
  const all = times(screen.container);
  expect(all.map((time) => time.textContent)).toStrictEqual([
    "just now",
    "yesterday",
    "Oct 9, 2026",
    "Oct 13, 2026",
    "Oct 15, 2026",
    "Oct 15, 2026, 12:00 AM",
  ]);
  expect(all[0]?.getAttribute("datetime")).toBe("2026-10-16T00:29:40.000Z");
  expect(all[0]?.getAttribute("title")).toBe("Oct 16, 2026, 12:29:40 AM");
  expect(all[2]?.getAttribute("title")).toBe("Oct 9, 2026, 12:30:00 AM");
  expect(all[4]?.getAttribute("datetime")).toBe("2026-10-15");
  expect(all.map((time) => time.hasAttribute("title"))).toStrictEqual([
    true,
    true,
    true,
    true,
    false,
    false,
  ]);
  // The four relative values share one clock: one listener and one timer.
  expect(listen.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(baseline + 1);
  await vi.advanceTimersByTimeAsync(60_000);
  await expect.poll(() => all[0]?.textContent).toBe("1 minute ago");
  visibility = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
  // Hidden, the clock holds no timer, so nothing can tick.
  expect(vi.getTimerCount()).toBe(baseline);
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  await nextFrames();
  expect(all[0]?.textContent).toBe("1 minute ago");
  visibility = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  await expect.poll(() => all[0]?.textContent).toBe("6 minutes ago");
  await i18n.changeLanguage("zh-CN");
  await expect
    .poll(() => all.slice(0, 5).map((time) => time.textContent))
    .toStrictEqual(["6分钟前", "昨天", "2026年10月9日", "2026年10月13日", "2026年10月15日"]);
  expect(all[0]?.getAttribute("title")).toBe("2026年10月16日 00:29:40");
});

it("measures relative dates from the browser clock rather than the start of its minute", async () => {
  vi.useFakeTimers({
    now: new Date("2026-10-16T00:45:30Z"),
    toFake: ["setTimeout", "clearTimeout", "Date"],
  });
  const screen = await mount(
    <>
      <TenonValue
        value="2026-10-16T00:00:20Z"
        valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
      />
      <TenonValue
        value="2026-10-16T00:44:50Z"
        valueType={{ type: "dateTime", timeZone: "UTC", relative: true }}
      />
    </>,
  );
  // 45:10 and 0:40 old at 00:45:30; measured from 00:45:00 the first would read 44 minutes.
  const all = times(screen.container);
  expect(all.map((time) => time.textContent)).toStrictEqual(["45 minutes ago", "just now"]);
  // The next minute tick re-renders with the clock then: 45:40 and 1:10 old.
  await vi.advanceTimersByTimeAsync(30_000);
  await expect
    .poll(() => all.map((time) => time.textContent))
    .toStrictEqual(["45 minutes ago", "1 minute ago"]);
});
