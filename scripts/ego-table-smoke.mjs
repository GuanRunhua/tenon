/* global taskSpace */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Run with Node: node scripts/ego-table-smoke.mjs
// Pure checks only: TENON_EGO_SELF_CHECK=1 node scripts/ego-table-smoke.mjs
const ROOT = globalThis.TENON_EGO_ROOT ?? resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (typeof taskSpace !== "function" && process.env.TENON_EGO_SELF_CHECK !== "1") {
  const source = await readFile(fileURLToPath(import.meta.url), "utf8");
  const result = spawnSync("ego-browser", ["nodejs"], {
    input: `globalThis.TENON_EGO_ROOT = ${JSON.stringify(ROOT)};\n${source}`,
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (result.error) {
    console.error("FAIL: installed ego-browser CLI is required");
  }
  process.exit(result.status ?? 1);
}
const WAIT = { timeout: 10_000 };
const NAVIGATION = { waitUntil: "domcontentloaded", timeout: 10_000 };
const SORT = "thead th:first-child button:not([aria-haspopup])";
const TIP = '[data-slot="tooltip-content"][data-open]';
const COLUMN_IDS = ["name", "email", "status", "createdAt", "actions"];
const WIDTHS = [372.5, 311.5, 202.5, 196.5, 96];
const LOGICAL_WIDTH = WIDTHS.reduce((total, width) => total + width, 0);
const { tableSettingsCacheSchema } = await import(
  pathToFileURL(
    resolve(ROOT, "apps/admin/src/components/tenon/tenon-table/schemas/table-settings.schema.ts"),
  )
);
const { TABLE_SETTINGS_PREFIX, TABLE_SETTINGS_VERSION } = await import(
  pathToFileURL(
    resolve(
      ROOT,
      "apps/admin/src/components/tenon/tenon-table/constants/table-settings.constants.ts",
    ),
  )
);

// Simple dotenv values cover the existing local configuration without exposing their contents.
function parseEnv(text) {
  return Object.fromEntries(
    text.split(/\r?\n/).flatMap((line) => {
      const match = line.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match) {
        return [];
      }
      let value = match[2];
      if (/^(["']).*\1$/.test(value)) {
        value = value.slice(1, -1);
      } else {
        value = value.replace(/\s+#.*$/, "");
      }
      return [[match[1], value]];
    }),
  );
}

// A sparse cache fixture changes only this table's local presentation, never development records.
function createFixture() {
  return tableSettingsCacheSchema.parse({
    version: TABLE_SETTINGS_VERSION,
    savedAt: Date.now(),
    order: COLUMN_IDS,
    hidden: ["roles"],
    pinning: { start: [], end: [] },
    sizes: Object.fromEntries(COLUMN_IDS.map((id, index) => [id, WIDTHS[index]])),
    resized: COLUMN_IDS.slice(0, 4),
    grow: Object.fromEntries(COLUMN_IDS.map((id) => [id, id === "actions" ? 0 : 1])),
    density: "standard",
    enableColumnResizing: true,
  });
}

// Browser geometry may round fractional CSS pixels; invalid measurements still fail.
function near(actual, expected, label) {
  assert(
    Number.isFinite(actual) && Math.abs(actual - expected) <= 1,
    `${label}: expected ${expected}, received ${actual}`,
  );
}

// Reduced motion can disable the transition property even when its duration remains declared.
function checkTransition(property, duration, reduced) {
  if (reduced) {
    assert(
      property === "none" || duration.split(",").every((value) => parseFloat(value) === 0),
      "Reduced-motion glyph transition is still active",
    );
  } else {
    assert(
      property.includes("color") && !/transform|translate|opacity|width|height/.test(property),
      "Glyph feedback must transition colour only",
    );
    assert(
      duration.split(",").every((value) => parseFloat(value) === 0.15),
      "Glyph colour transition must last 150ms",
    );
  }
}

// Read only dimensions and styles, keeping account names, row contents and session data private.
async function inspect(page) {
  return page.evaluate(() => {
    const table = document.querySelector("table");
    const scroll = table?.closest('[data-slot="table-container"]');
    const headers = [...(table?.querySelectorAll("thead tr:first-child th") ?? [])];
    const cells = [...(table?.querySelectorAll("tbody tr:first-child td") ?? [])];
    const sort = headers[0]?.querySelector("button:not([aria-haspopup])");
    const icon = sort?.querySelector("svg");
    if (!table || !scroll || headers.length !== 5 || cells.length !== 5 || !sort || !icon) {
      throw new Error(
        "The existing Users fixture needs rows, five flat columns and an Actions column",
      );
    }
    const box = (element) => {
      const bounds = element.getBoundingClientRect();
      return {
        left: bounds.left,
        right: bounds.right,
        top: bounds.top,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const primaryProbe = document.createElement("span");
    primaryProbe.style.cssText = "position:fixed;visibility:hidden;color:var(--primary)";
    document.body.append(primaryProbe);
    const primary = getComputedStyle(primaryProbe).color;
    primaryProbe.remove();
    return {
      header: box(headers[0]),
      table: box(table),
      scrollWidth: scroll.clientWidth,
      columnWidths: headers.map((element) => box(element).width),
      actionsHeader: box(headers[4]),
      actionsCell: box(cells[4]),
      headerSpan: headers[4].colSpan,
      cellSpan: cells[4].colSpan,
      actionsPosition: getComputedStyle(cells[4]).position,
      standaloneSpacer: Boolean(table.querySelector("th[data-spacer],td[data-spacer]")),
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
      sort: new URL(location.href).searchParams.get("sort"),
      label: sort.getAttribute("aria-label"),
      primary,
      colour: getComputedStyle(icon).color,
      transition: getComputedStyle(icon).transitionProperty,
      duration: getComputedStyle(icon).transitionDuration,
    };
  });
}

// Inspect protocol error metadata only; console arguments and session/response bodies are never printed.
async function checkEvents(page, stage, allowUnauthorized = false) {
  for (const event of await page.events()) {
    const method = event.method ?? event.name ?? event.type;
    const params = event.params ?? event;
    const entry = params.entry;
    const expectedUnauthorized =
      allowUnauthorized && entry?.text?.includes("401") && entry?.url?.includes("/api/");
    const isError =
      method === "Runtime.exceptionThrown" ||
      (method === "Runtime.consoleAPICalled" && params.type === "error") ||
      (method === "Log.entryAdded" && entry?.level === "error" && !expectedUnauthorized);
    assert(!isError, `Unexpected browser runtime/log error during ${stage}`);
  }
}

// The real pointer release must still hit the stretched native button after its active styles apply.
async function sortAt(page, x, y, expected) {
  await page.mouse.move(x, y, { label: "check header sort target" });
  await page.mouse.down();
  try {
    const hit = await page.evaluate(
      ({ x, y }) => {
        const button = document.querySelector("thead th:first-child button:not([aria-haspopup])");
        return {
          ownsHit: document.elementFromPoint(x, y)?.closest("button") === button,
          translate: button && getComputedStyle(button).translate,
          width: button && parseFloat(getComputedStyle(button, "::before").width),
          headerWidth: button?.closest("th")?.getBoundingClientRect().width,
        };
      },
      { x, y },
    );
    assert(
      hit.ownsHit && hit.translate === "none",
      "Pressed header blank/padding lost its native sort target",
    );
    near(hit.width, hit.headerWidth, "Pressed sort pseudo-element width");
  } finally {
    await page.mouse.up();
  }
  await page.waitForFunction(
    (value) => new URL(location.href).searchParams.get("sort") === value,
    expected,
    WAIT,
  );
}

// One space owns temporary preferences and both viewport cases, with exact cleanup.
async function runSmoke() {
  let task;
  let page;
  let baseline;
  let stage = "local prerequisites";
  let failure;
  try {
    const adminEnv = parseEnv(
      await readFile(resolve(ROOT, "apps/admin/.env.local"), "utf8").catch((error) => {
        if (error.code === "ENOENT") {
          return "";
        }
        throw error;
      }),
    );
    const port = Number(process.env.ADMIN_PORT ?? adminEnv.ADMIN_PORT ?? 16000);
    assert(
      Number.isInteger(port) && port > 0 && port < 65536,
      "ADMIN_PORT must identify the existing Admin service",
    );
    assert(
      typeof taskSpace === "function",
      "Invoke this script with node scripts/ego-table-smoke.mjs",
    );
    const origin = `http://localhost:${port}`;
    task = await taskSpace("Tenon table smoke");
    page = task.page("p1");
    console.log(`Ego table smoke: space ${task.spaceId}`);
    await page.cdp("Runtime.enable");
    await page.cdp("Log.enable");
    await page.cdp("Emulation.setDeviceMetricsOverride", {
      width: 2000,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await page.cdp("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
    });
    stage = "service/authentication prerequisites";
    // The JSON health document establishes the origin before app startup can sweep preference caches.
    await page.goto(`${origin}/api/health`, NAVIGATION);
    // Require the existing session before any Admin layout can sweep the affected preference.
    const session = await page.evaluate(async () => {
      const response = await fetch("/api/auth/get-session", {
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error("Session prerequisite unavailable");
      }
      const result = await response.json();
      return result?.user
        ? { id: result.user.id, pendingSetup: result.user.isPasswordSetupRequired === true }
        : null;
    });
    assert(
      typeof session?.id === "string" && session.id,
      "An existing signed-in account with Users access is required; sign in before running this smoke",
    );
    const key = `${TABLE_SETTINGS_PREFIX}${session.id}:users`;
    baseline = { key, raw: await page.evaluate((key) => localStorage.getItem(key), key) };
    assert(
      !session.pendingSetup,
      "The existing account needs password setup; this smoke never changes passwords",
    );
    await checkEvents(page, "authentication", true);
    stage = "existing Users fixture";
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
      key,
      value: JSON.stringify(createFixture()),
    });
    await page.goto(`${origin}/system/users?status=deleted`, NAVIGATION);
    await page.waitForFunction(
      ({ widths, logical }) => {
        const table = document.querySelector("table");
        const scroll = table?.closest('[data-slot="table-container"]');
        const headers = [...(table?.querySelectorAll("thead tr:first-child th") ?? [])];
        const cells = [...(table?.querySelectorAll("tbody tr:first-child td") ?? [])];
        return (
          headers.length === 5 &&
          cells.length === 5 &&
          scroll?.clientWidth > logical + 50 &&
          headers[4].colSpan === 2 &&
          cells[4].colSpan === 2 &&
          widths.every(
            (width, index) => Math.abs(headers[index].getBoundingClientRect().width - width) <= 1,
          ) &&
          Math.abs(table.getBoundingClientRect().width - scroll.clientWidth) <= 1
        );
      },
      { widths: WIDTHS.slice(0, 4), logical: LOGICAL_WIDTH },
      WAIT,
    );
    const wide = await inspect(page);
    assert(
      wide.scrollWidth > LOGICAL_WIDTH + 50,
      "The 2000px viewport needs genuine trailing residual space",
    );
    wide.columnWidths
      .slice(0, 4)
      .forEach((width, index) => near(width, WIDTHS[index], "Manual data width"));
    near(wide.table.width, wide.scrollWidth, "Desktop table fills its scrollport");
    near(wide.actionsHeader.right, wide.table.right, "Trailing header ends with table");
    near(wide.actionsCell.right, wide.table.right, "Trailing body ends with table");
    assert(
      wide.headerSpan === 2 && wide.cellSpan === 2 && !wide.standaloneSpacer,
      "Unpinned Actions must merge its residual header/body track",
    );
    near(wide.actionsHeader.width, wide.scrollWidth - LOGICAL_WIDTH + 96, "Trailing display width");
    stage = "native header pointer/tooltip checks";
    await sortAt(page, wide.header.right - 48, wide.header.top + wide.header.height / 2, "name");
    await page.waitForFunction((selector) => !document.querySelector(selector), TIP, WAIT);
    await page.mouse.move(0, 0, { label: "leave sorted header" });
    await page.hover(SORT, { label: "show next sorting action" });
    await page.waitForFunction(
      ({ selector, tip }) =>
        document.querySelector(tip)?.textContent ===
        document.querySelector(selector)?.getAttribute("aria-label"),
      { selector: SORT, tip: TIP },
      WAIT,
    );
    await sortAt(page, wide.header.left + 8, wide.header.top + wide.header.height / 2, "-name");
    await sortAt(page, wide.header.left + wide.header.width / 2, wide.header.top + 4, null);
    await page.mouse.move(0, 0, { label: "leave inactive header" });
    await page.keyboard.press("Tab");
    await page.focus(SORT);
    await page.waitForFunction(
      ({ selector, tip }) =>
        document.querySelector(tip)?.textContent ===
        document.querySelector(selector)?.getAttribute("aria-label"),
      { selector: SORT, tip: TIP },
      WAIT,
    );
    await page.waitForFunction(
      ({ selector, primary }) =>
        getComputedStyle(document.querySelector(`${selector} svg`)).color === primary,
      { selector: SORT, primary: wide.primary },
      WAIT,
    );
    const feedback = await inspect(page);
    checkTransition(feedback.transition, feedback.duration, false);
    assert(feedback.colour === feedback.primary, "Keyboard-visible glyph must match Primary");
    stage = "reduced motion";
    await page.cdp("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await page.waitForFunction(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      undefined,
      WAIT,
    );
    const reduced = await inspect(page);
    checkTransition(reduced.transition, reduced.duration, true);
    stage = "narrow unpinned Actions/internal scrolling";
    await page.cdp("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await page.waitForFunction(
      (logical) => {
        const table = document.querySelector("table");
        const header = table?.querySelector("thead tr:first-child th:last-child");
        const cell = table?.querySelector("tbody tr:first-child td:last-child");
        return (
          innerWidth === 390 &&
          document.documentElement.scrollWidth <= 391 &&
          header?.colSpan === 1 &&
          cell?.colSpan === 1 &&
          ["static", "relative"].includes(getComputedStyle(cell).position) &&
          Math.abs(table.getBoundingClientRect().width - logical) <= 1
        );
      },
      LOGICAL_WIDTH,
      WAIT,
    );
    const narrow = await inspect(page);
    assert(narrow.documentWidth <= 391, "Narrow Users must not widen the document");
    near(narrow.table.width, LOGICAL_WIDTH, "Narrow table retains manual logical widths");
    assert(
      narrow.headerSpan === 1 &&
        narrow.cellSpan === 1 &&
        ["static", "relative"].includes(narrow.actionsPosition),
      "Narrow explicitly unpinned Actions must stay in normal flow with one track",
    );
    near(narrow.actionsHeader.width, 96, "Narrow Actions base width");
    assert(
      narrow.scrollWidth < narrow.table.width,
      "Narrow overflow must belong to the table scrollport",
    );
    const scrolled = await page.evaluate(() => {
      const scroll = document.querySelector("table")?.closest('[data-slot="table-container"]');
      scroll.scrollLeft = scroll.scrollWidth;
      return scroll.scrollLeft;
    });
    assert(scrolled > 0, "The existing table must scroll horizontally inside its scrollport");
    await checkEvents(page, "table checks");
  } catch (error) {
    failure = error;
    console.error(
      `FAIL: ${stage}${error instanceof assert.AssertionError ? `: ${error.message}` : " (browser/service prerequisite or command failed)"}`,
    );
    if (page && stage === "narrow unpinned Actions/internal scrolling") {
      const layout = await inspect(page).catch(() => null);
      if (layout) {
        console.error("Narrow layout:", {
          viewport: layout.viewportWidth,
          document: layout.documentWidth,
          table: layout.table.width,
          scrollport: layout.scrollWidth,
          headerSpan: layout.headerSpan,
          bodySpan: layout.cellSpan,
          actionsPosition: layout.actionsPosition,
        });
      }
    }
  } finally {
    try {
      if (page && baseline) {
        await page.evaluate(({ key, raw }) => {
          if (raw === null) {
            localStorage.removeItem(key);
          } else {
            localStorage.setItem(key, raw);
          }
        }, baseline);
        const restored = await page.evaluate(
          ({ key, raw }) => localStorage.getItem(key) === raw,
          baseline,
        );
        assert(restored, "Exact Users preference restoration failed");
      }
    } catch {
      failure ??= new Error("cleanup");
      console.error("FAIL: exact preference restoration requires attention");
    }
    try {
      if (page) {
        await page.cdp("Emulation.setEmulatedMedia", { features: [] });
        await page.cdp("Emulation.clearDeviceMetricsOverride");
      }
    } catch {
      failure ??= new Error("emulation");
      console.error("FAIL: emulation restoration requires attention");
    } finally {
      if (task) {
        try {
          await task.finish({ keep: [] });
        } catch {
          failure ??= new Error("finish");
          console.error("FAIL: Ego task-space completion requires attention");
        }
      }
    }
  }
  process.exitCode = failure ? 1 : 0;
  if (!failure) {
    console.log(
      "PASS: Users header/tooltip/motion/residual/narrow smoke; exact preference restored. Grouped/permission browser variants were not exercised.",
    );
  }
}

if (process.env.TENON_EGO_SELF_CHECK === "1") {
  const fixture = createFixture();
  assert.deepEqual(fixture.hidden, ["roles"]);
  assert.equal(LOGICAL_WIDTH, 1179);
  assert.deepEqual(parseEnv('ADMIN_PORT=16000\nVALUE="kept # text"\nOTHER=plain # note'), {
    ADMIN_PORT: "16000",
    VALUE: "kept # text",
    OTHER: "plain",
  });
  assert.throws(() => tableSettingsCacheSchema.parse({ ...fixture, version: -1 }));
  near(96.5, 96, "Fractional tolerance");
  assert.throws(() => near(NaN, 96, "Invalid geometry"));
  checkTransition("color, fill, stroke", "0.15s", false);
  checkTransition("none", "0.15s", true);
  assert.throws(() => checkTransition("color, transform", "0.15s", false));
  console.log("PASS: table fixture, env parsing, geometry and reduced-motion self-check");
} else {
  await runSmoke();
}
