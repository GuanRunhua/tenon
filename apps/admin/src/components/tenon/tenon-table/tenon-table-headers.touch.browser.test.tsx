import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

import { stopTouchEmulation } from "#test/pointer.ts";
import { filterIcon, sortIcon } from "#test/tenon-table-headers.tsx";
import { cleanupCard, COLUMN_HELPER, COLUMNS, mountCard, setUpCard } from "#test/tenon-table.tsx";

beforeEach(setUpCard);
afterEach(async () => {
  await stopTouchEmulation();
  cleanupCard();
});

it("shows every idle sort and filter icon on touch", async () => {
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([
      ...COLUMNS,
      COLUMN_HELPER.accessor("rank", { header: "Rank" }),
    ]),
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  const icons = () => [sortIcon("Rank"), filterIcon("Rank"), filterIcon("Status")];
  // Touch has no hover, so every header icon shows.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(icons).toStrictEqual(["1", "1", "1"]);
  expect(filterIcon("Record title")).toBe("1");
});
