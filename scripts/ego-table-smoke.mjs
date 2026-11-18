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
const HIDDEN_IDS = ["twoFactorEnabled", "lastSignInAt", "roles"];
const WIDTHS = [372.5, 311.5, 202.5, 196.5, 52];
const LOGICAL_WIDTH = WIDTHS.reduce((total, width) => total + width, 0);
// A desktop width whose scrollport is narrower than the columns, so the table scrolls within it.
const NARROW_WIDTH = 1024;
// Below 768px Users shows a card per row instead of the table.
const PHONE_WIDTH = 390;
// Users' fill column: Name, the first of its two widest declared data columns.
const FILL_ID = "name";
const FILL_INDEX = COLUMN_IDS.indexOf(FILL_ID);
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
    order: [...COLUMN_IDS, ...HIDDEN_IDS],
    hidden: HIDDEN_IDS,
    pinning: { start: [], end: [] },
    sizes: Object.fromEntries(COLUMN_IDS.map((id, index) => [id, WIDTHS[index]])),
    density: "standard",
  });
}

// The fill column takes what the other sizes leave of the scrollport, never less than its own size.
function getFillWidth(scrollportWidth) {
  return Math.max(WIDTHS[FILL_INDEX], scrollportWidth - LOGICAL_WIDTH + WIDTHS[FILL_INDEX]);
}

// Browser geometry may round fractional CSS pixels; invalid measurements still fail.
function near(actual, expected, label) {
  assert(
    Number.isFinite(actual) && Math.abs(actual - expected) <= 1,
    `${label}: expected ${expected}, received ${actual}`,
  );
}

// One track per column and exactly one fill `<col>`, the column the code chooses for Users.
function checkColumns(layout) {
  assert(
    layout.colCount === 5 && layout.spans.every((span) => span === 1),
    "Every header and body cell must span exactly one of five columns",
  );
  assert.deepEqual(
    layout.fillIds,
    [{ id: FILL_ID, index: FILL_INDEX }],
    "Exactly one fill column, Name, must take the leftover width",
  );
}

// Each card has a title, Users' Actions beside it and the three other visible columns as fields.
function checkCards(cards) {
  assert(cards.tables === 0 && cards.count > 0, "Phone Users must show cards instead of a table");
  assert(
    cards.items.every((card) => card.titled && card.headCells === 2 && card.fields === 3),
    "Each card needs a title, its Actions beside it and the Email, Status and Created at fields",
  );
  assert(
    cards.items.every((card) => card.left >= 0 && card.right <= cards.viewportWidth) &&
      cards.documentWidth <= cards.viewportWidth + 1,
    "Phone cards must stay within the viewport without widening the document",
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
      // Tailwind's transition-colors lists every colour property; an idle sort icon also fades in.
      property.includes("color") &&
        property
          .split(",")
          .every((name) =>
            /^(opacity|fill|stroke|[\w-]*color|--tw-gradient-\w+)$/.test(name.trim()),
          ),
      "Glyph feedback must transition colour and opacity only",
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
    const cols = [...(table?.querySelectorAll("colgroup > col") ?? [])];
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
      cellWidths: cells.map((element) => box(element).width),
      actionsHeader: box(headers[4]),
      actionsCell: box(cells[4]),
      spans: [...headers, ...cells].map((element) => element.colSpan),
      colCount: cols.length,
      fillIds: cols.flatMap((col, index) =>
        col.dataset.fill === undefined ? [] : [{ id: col.dataset.fill, index }],
      ),
      actionsPosition: getComputedStyle(cells[4]).position,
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

// Read only counts and dimensions of the cards, never their titles or values.
async function inspectCards(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('article[data-slot="table-card-item"]')];
    return {
      tables: document.querySelectorAll("table").length,
      count: cards.length,
      items: cards.map((card) => {
        const bounds = card.getBoundingClientRect();
        return {
          titled: Boolean(
            document
              .getElementById(card.getAttribute("aria-labelledby") ?? "")
              ?.textContent?.trim(),
          ),
          headCells: card.firstElementChild?.children.length ?? 0,
          fields: card.querySelectorAll("dt").length,
          left: bounds.left,
          right: bounds.right,
        };
      }),
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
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
      ({ widths, fill, logical }) => {
        const table = document.querySelector("table");
        const scroll = table?.closest('[data-slot="table-container"]');
        const headers = [...(table?.querySelectorAll("thead tr:first-child th") ?? [])];
        const cells = [...(table?.querySelectorAll("tbody tr:first-child td") ?? [])];
        return (
          headers.length === 5 &&
          cells.length === 5 &&
          scroll?.clientWidth > logical + 50 &&
          table.querySelector("colgroup > col[data-fill]") !== null &&
          widths.every(
            (width, index) =>
              index === fill || Math.abs(headers[index].getBoundingClientRect().width - width) <= 1,
          ) &&
          Math.abs(table.getBoundingClientRect().width - scroll.clientWidth) <= 1
        );
      },
      { widths: WIDTHS, fill: FILL_INDEX, logical: LOGICAL_WIDTH },
      WAIT,
    );
    const wide = await inspect(page);
    checkColumns(wide);
    assert(
      wide.scrollWidth > LOGICAL_WIDTH + 50,
      "The 2000px viewport needs genuine leftover width",
    );
    WIDTHS.forEach((width, index) => {
      if (index !== FILL_INDEX) {
        near(wide.columnWidths[index], width, "Manual column header width");
        near(wide.cellWidths[index], width, "Manual column body width");
      }
    });
    near(wide.table.width, wide.scrollWidth, "Desktop table fills its scrollport");
    near(
      wide.columnWidths[FILL_INDEX],
      getFillWidth(wide.scrollWidth),
      "Fill column header takes the leftover width",
    );
    near(
      wide.cellWidths[FILL_INDEX],
      getFillWidth(wide.scrollWidth),
      "Fill column body takes the leftover width",
    );
    near(wide.actionsHeader.right, wide.table.right, "Trailing header ends with table");
    near(wide.actionsCell.right, wide.table.right, "Trailing body ends with table");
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
    // Keyboard focus adds the key line below the action label (D-880); hover above does not.
    await page.waitForFunction(
      ({ selector, tip }) => {
        const label = document.querySelector(selector)?.getAttribute("aria-label");
        const text = document.querySelector(tip)?.textContent;
        return Boolean(label && text?.startsWith(label) && text.length > label.length);
      },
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
    stage = "narrow fill column/internal scrolling";
    await page.cdp("Emulation.setDeviceMetricsOverride", {
      width: NARROW_WIDTH,
      height: 844,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await page.waitForFunction(
      ({ logical, width }) => {
        const table = document.querySelector("table");
        const cell = table?.querySelector("tbody tr:first-child td:last-child");
        return (
          innerWidth === width &&
          document.documentElement.scrollWidth <= width + 1 &&
          cell !== null &&
          ["static", "relative"].includes(getComputedStyle(cell).position) &&
          Math.abs(table.getBoundingClientRect().width - logical) <= 1
        );
      },
      { logical: LOGICAL_WIDTH, width: NARROW_WIDTH },
      WAIT,
    );
    const narrow = await inspect(page);
    checkColumns(narrow);
    assert(narrow.documentWidth <= NARROW_WIDTH + 1, "Narrow Users must not widen the document");
    near(narrow.table.width, LOGICAL_WIDTH, "Narrow table keeps the sum of column sizes");
    WIDTHS.forEach((width, index) => {
      near(narrow.columnWidths[index], width, "Narrow column keeps its size");
    });
    assert(
      ["static", "relative"].includes(narrow.actionsPosition),
      "Narrow explicitly unpinned Actions must stay in normal flow",
    );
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
    stage = "phone cards";
    await page.cdp("Emulation.setDeviceMetricsOverride", {
      width: PHONE_WIDTH,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await page.waitForFunction(
      (width) =>
        innerWidth === width &&
        !document.querySelector("table") &&
        document.querySelector('article[data-slot="table-card-item"]') !== null,
      PHONE_WIDTH,
      WAIT,
    );
    checkCards(await inspectCards(page));
    await checkEvents(page, "table and card checks");
  } catch (error) {
    failure = error;
    console.error(
      `FAIL: ${stage}${error instanceof assert.AssertionError ? `: ${error.message}` : " (browser/service prerequisite or command failed)"}`,
    );
    if (page && stage === "phone cards") {
      const cards = await inspectCards(page).catch(() => null);
      if (cards) {
        console.error("Phone cards:", {
          viewport: cards.viewportWidth,
          document: cards.documentWidth,
          tables: cards.tables,
          cards: cards.items.map(({ titled, headCells, fields, left, right }) => ({
            titled,
            headCells,
            fields,
            left,
            right,
          })),
        });
      }
    }
    if (page && stage === "narrow fill column/internal scrolling") {
      const layout = await inspect(page).catch(() => null);
      if (layout) {
        console.error("Narrow layout:", {
          viewport: layout.viewportWidth,
          document: layout.documentWidth,
          table: layout.table.width,
          scrollport: layout.scrollWidth,
          columns: layout.columnWidths,
          spans: layout.spans,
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
      "PASS: Users header/tooltip/motion/fill-column/narrow/phone-card smoke; exact preference restored. Grouped/permission browser variants were not exercised.",
    );
  }
}

if (process.env.TENON_EGO_SELF_CHECK === "1") {
  const fixture = createFixture();
  assert.deepEqual(fixture.hidden, HIDDEN_IDS);
  assert.equal(LOGICAL_WIDTH, 1135);
  near(getFillWidth(1950), 1187.5, "Wide fill width");
  near(getFillWidth(358), 372.5, "Narrow fill floor");
  const columns = {
    colCount: 5,
    spans: Array.from({ length: 10 }, () => 1),
    fillIds: [{ id: FILL_ID, index: FILL_INDEX }],
  };
  checkColumns(columns);
  assert.throws(() => checkColumns({ ...columns, spans: [...columns.spans.slice(1), 2] }));
  assert.throws(() => checkColumns({ ...columns, colCount: 6 }));
  assert.deepEqual(parseEnv('ADMIN_PORT=16000\nVALUE="kept # text"\nOTHER=plain # note'), {
    ADMIN_PORT: "16000",
    VALUE: "kept # text",
    OTHER: "plain",
  });
  assert.throws(() => tableSettingsCacheSchema.parse({ ...fixture, version: -1 }));
  near(96.5, 96, "Fractional tolerance");
  assert.throws(() => near(NaN, 96, "Invalid geometry"));
  const card = { titled: true, headCells: 2, fields: 3, left: 16, right: 374 };
  const cards = { tables: 0, count: 1, items: [card], documentWidth: 390, viewportWidth: 390 };
  checkCards(cards);
  assert.throws(() => checkCards({ ...cards, tables: 1 }));
  assert.throws(() => checkCards({ ...cards, items: [{ ...card, titled: false }] }));
  assert.throws(() => checkCards({ ...cards, items: [{ ...card, fields: 2 }] }));
  assert.throws(() => checkCards({ ...cards, items: [{ ...card, right: 400 }] }));
  checkTransition("color, fill, stroke", "0.15s", false);
  checkTransition("color, opacity", "0.15s", false);
  checkTransition("none", "0.15s", true);
  assert.throws(() => checkTransition("color, transform", "0.15s", false));
  assert.throws(() => checkTransition("color, filter", "0.15s", false));
  console.log("PASS: table fixture, env parsing, geometry, card and reduced-motion self-check");
} else {
  await runSmoke();
}
