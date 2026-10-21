import { expect, it } from "vite-plus/test";

import { tableDemoSearchConfig } from "../schemas/table-demo.schema.ts";
import type { TableDemoModel, TableDemoRecord } from "../types/table-demo.types.ts";
import { createTableDemoFixture, createTableDemoWrite } from "./table-demo-fixture.factory.ts";

// The simulated transport has concrete native read/write shapes without an editable-session mirror.
function firstRecord(fixture: ReturnType<typeof createTableDemoFixture>): TableDemoRecord {
  const record = fixture.store.getState().records.operations[0];
  if (!record) {
    throw new Error("Expected seeded fixture record");
  }
  return record;
}
function input(value: object = {}) {
  return tableDemoSearchConfig.offsetInput.parse(value);
}
function model(record: TableDemoRecord): TableDemoModel {
  return {
    name: "Updated record",
    budget: record.budget,
    enabled: record.enabled,
    memo: "Saved memo",
    localNote: "Never written",
  };
}

it("returns truthful requested pages/counts and corrects only an out-of-range position", async () => {
  const fixture = createTableDemoFixture();
  const first = await fixture.read("operations", input());
  const second = await fixture.read("operations", input({ page: 2 }));
  expect(first.items).toHaveLength(20);
  expect(second.items).toHaveLength(5);
  expect(second.pagination).toStrictEqual({
    page: 2,
    pageSize: 20,
    total: 25,
    pageCount: 2,
    hasNextPage: false,
    hasPreviousPage: true,
  });
  expect(new Set([...first.items, ...second.items].map((row) => row.id)).size).toBe(25);
  expect((await fixture.read("operations", input({ page: 99 }))).pagination.page).toBe(2);
});

it("applies keyword, compound filters, numeric sorting and matching counts to the same record set", async () => {
  const fixture = createTableDemoFixture();
  const page = await fixture.read(
    "operations",
    input({
      q: "review",
      sort: "-budget",
      pageSize: 50,
      filter: {
        combinator: "and",
        rules: [
          { field: "enabled", operator: "=", value: true },
          { field: "budget", operator: ">=", value: 10 },
        ],
      },
    }),
  );
  expect(page.items.length).toBeGreaterThan(0);
  expect(page.pagination.total).toBe(page.items.length);
  expect(
    page.items.every(
      (record) =>
        (record.name.toLowerCase().includes("review") ||
          record.memo.toLowerCase().includes("review")) &&
        record.enabled &&
        record.budget !== null &&
        record.budget >= 10,
    ),
  ).toBe(true);
  expect(
    page.items.some(
      (record) => record.name === "Export schedule" && record.memo.toLowerCase().includes("review"),
    ),
  ).toBe(true);
  expect(page.items.map((record) => record.budget)).toStrictEqual(
    page.items
      .map((record) => record.budget)
      .toSorted((left, right) => (right ?? -Infinity) - (left ?? -Infinity)),
  );
});

it("projects the complete Form explicitly, acknowledges once and follows filtered result membership", async () => {
  const fixture = createTableDemoFixture();
  const record = firstRecord(fixture);
  const payload = createTableDemoWrite(record, model(record));
  expect(payload).not.toHaveProperty("localNote");
  expect(payload.changes).not.toHaveProperty("localNote");
  expect(payload.changes).not.toHaveProperty("id");
  fixture.store.setState({ result: "filtered" });
  const acknowledged = await fixture.write("operations", payload);
  expect(acknowledged).toMatchObject({ id: record.id, name: "Updated record", revision: 2 });
  const page = await fixture.read("operations", input());
  expect(page.items.some((row) => row.id === record.id)).toBe(false);
  expect(page.pagination.total).toBe(24);
  expect(fixture.store.getState()).toMatchObject({
    writes: 1,
    lastWrite: { phase: "acknowledged" },
  });
});

it("separates query absence, revocation and explicit deletion from native captured record objects", async () => {
  const fixture = createTableDemoFixture();
  const record = firstRecord(fixture);
  fixture.setAbsent(record.id, true);
  expect((await fixture.read("operations", input())).pagination.total).toBe(24);
  expect(fixture.store.getState().deleted).toStrictEqual([]);
  fixture.setAbsent(record.id, false);
  fixture.backgroundChange("operations", record.id);
  expect(record.budget).toBe(7);
  expect(record.revision).toBe(1);
  expect(firstRecord(fixture)).toMatchObject({ budget: 17, revision: 2 });
  fixture.setRevoked(record.id, true);
  expect((await fixture.read("operations", input())).pagination.total).toBe(25);
  fixture.deleteRecord(record.id);
  expect((await fixture.read("operations", input())).pagination.total).toBe(24);
  fixture.restoreRecord(record.id);
  expect(fixture.store.getState().deleted).toStrictEqual([]);
  expect(fixture.store.getState().revoked).toStrictEqual([]);
});

it("retains dispatched uncertainty and rejects conflicts without fabricating an acknowledgement or retry", async () => {
  const fixture = createTableDemoFixture();
  const record = firstRecord(fixture);
  fixture.store.setState({ result: "unconfirmed" });
  await expect(
    fixture.write("operations", createTableDemoWrite(record, model(record))),
  ).rejects.toMatchObject({ reason: "network" });
  expect(firstRecord(fixture)).toMatchObject({ name: "Updated record", revision: 2 });
  expect(fixture.store.getState()).toMatchObject({
    writes: 1,
    uncertain: [record.id],
    lastWrite: { phase: "unconfirmed" },
  });
  fixture.releaseUncertainLocks();
  fixture.store.setState({ result: "success" });
  await expect(
    fixture.write("operations", createTableDemoWrite(record, model(record))),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(fixture.store.getState().lastWrite).toMatchObject({ phase: "rejected" });
  expect(firstRecord(fixture).revision).toBe(2);
});

it("holds the actual business Promise until completion and preserves ACK through a later read failure", async () => {
  const fixture = createTableDemoFixture();
  const record = firstRecord(fixture);
  fixture.store.setState({ result: "delayed" });
  const pending = fixture.write("operations", createTableDemoWrite(record, model(record)));
  expect(fixture.store.getState().pendingWrites).toStrictEqual([record.id]);
  expect(firstRecord(fixture)).toBe(record);
  fixture.completeWrites();
  await pending;
  const acknowledged = firstRecord(fixture);
  fixture.store.setState({ result: "postAck" });
  await fixture.write(
    "operations",
    createTableDemoWrite(acknowledged, { ...model(acknowledged), name: "Second confirmed write" }),
  );
  await expect(fixture.read("operations", input())).rejects.toThrow("Simulated list read failure");
  expect(firstRecord(fixture).name).toBe("Second confirmed write");
  expect(fixture.store.getState().writes).toBe(2);
  fixture.recoverReads();
  const recovered = await fixture.read("operations", input({ q: "Second confirmed write" }));
  expect(recovered.pagination.total).toBe(1);
  expect(recovered.items.map((row) => row.name)).toStrictEqual(["Second confirmed write"]);
  expect(fixture.store.getState().writes).toBe(2);
});

it("keeps false/field rejection unacknowledged and makes cooperative wait cancellation nonmutating", async () => {
  const fixture = createTableDemoFixture();
  const record = firstRecord(fixture);
  fixture.store.setState({ result: "false" });
  expect(await fixture.write("operations", createTableDemoWrite(record, model(record)))).toBe(
    false,
  );
  fixture.store.setState({ result: "rejected" });
  await expect(
    fixture.write("operations", createTableDemoWrite(record, model(record))),
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
    data: { issues: [{ path: ["name"], code: "INVALID_VALUE" }] },
  });
  expect(firstRecord(fixture)).toBe(record);
  fixture.store.setState({ policy: "wait" });
  const controller = new AbortController();
  const pending = fixture.checkPolicy({ kind: "local" }, controller.signal);
  expect(fixture.store.getState().waitingPolicies).toBe(1);
  controller.abort();
  expect(await pending).toBe(false);
  expect(fixture.store.getState().waitingPolicies).toBe(0);
  const next = fixture.checkPolicy({ kind: "local" }, new AbortController().signal);
  fixture.completePolicies(true);
  expect(await next).toBe(true);
  expect(firstRecord(fixture)).toBe(record);
});
