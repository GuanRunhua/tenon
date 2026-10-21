import { keepPreviousData } from "@tanstack/react-query";
import { createStore } from "zustand/vanilla";

import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import {
  TenonCommunicationException,
  TenonRemoteException,
  TENON_ERRORS,
  VALIDATION_RULES,
} from "@tenon/exceptions";

import { tableDemoSearchConfig, tableDemoWriteSchema } from "../schemas/table-demo.schema.ts";
import type {
  TableDemoGroup,
  TableDemoInput,
  TableDemoModel,
  TableDemoPage,
  TableDemoPolicy,
  TableDemoRecord,
  TableDemoResult,
  TableDemoWrite,
} from "../types/table-demo.types.ts";

type WriteEvidence = {
  attempt: number;
  owner: string;
  payload: TableDemoWrite | { name: string };
  phase: "pending" | "acknowledged" | "refused" | "rejected" | "unconfirmed";
};
type FixtureState = {
  records: Record<TableDemoGroup, TableDemoRecord[]>;
  absent: readonly string[];
  deleted: readonly string[];
  revoked: readonly string[];
  uncertain: readonly string[];
  result: TableDemoResult;
  policy: TableDemoPolicy;
  lockUnconfirmed: boolean;
  failedReads: readonly TableDemoGroup[];
  pendingWrites: readonly string[];
  waitingPolicies: number;
  reads: number;
  writes: number;
  lastWrite: WriteEvidence | undefined;
  profileName: string;
};
const NAMES = {
  operations: [
    "Account review",
    "Export schedule",
    "Audit retention",
    "Monthly report",
    "Access review",
  ],
  notifications: [
    "Weekly digest",
    "Security summary",
    "Approval reminders",
    "Daily summary",
    "Delivery report",
  ],
};

// More than one real page makes pagination and requested addresses observable in the Demo.
function createRecords(group: TableDemoGroup): TableDemoRecord[] {
  return Array.from({ length: group === "operations" ? 25 : 5 }, (_, index) => {
    let budget: number | null = (index + 1) * 10;
    if (index === 0) {
      budget = 7;
    } else if (index === 6) {
      budget = null;
    }
    return {
      id: `${group}-${String(index + 1).padStart(2, "0")}`,
      name: `${NAMES[group][index % NAMES[group].length]}${index < 5 ? "" : ` ${index + 1}`}`,
      budget,
      enabled: index % 3 !== 2,
      memo: index === 1 ? "Send the summary\nafter the weekly review." : "",
      revision: 1,
    };
  });
}

type Filter = NonNullable<TableDemoInput["filter"]>;
type Rule = Exclude<Filter["rules"][number], { rules: unknown }>;

// Only the concrete Demo's validated text, numeric and boolean rule families are evaluated here.
function matchesRule(record: TableDemoRecord, rule: Rule): boolean {
  const current = record[rule.field];
  if (rule.operator === "null") {
    return current === null;
  }
  if (rule.operator === "notNull") {
    return current !== null;
  }
  if (current === null || !("value" in rule)) {
    return false;
  }
  const value = rule.value;
  if (typeof current === "string" && typeof value === "string") {
    const text = current.toLowerCase();
    const expected = value.toLowerCase();
    switch (rule.operator) {
      case "contains":
        return text.includes(expected);
      case "doesNotContain":
        return !text.includes(expected);
      case "beginsWith":
        return text.startsWith(expected);
      case "endsWith":
        return text.endsWith(expected);
      case "=":
        return text === expected;
      case "!=":
        return text !== expected;
      default:
        return false;
    }
  }
  if (typeof current === "number") {
    if (rule.operator === "between" && Array.isArray(value)) {
      const [lower, upper] = value;
      return (
        typeof lower === "number" &&
        typeof upper === "number" &&
        current >= lower &&
        current <= upper
      );
    }
    if (typeof value !== "number") {
      return false;
    }
    switch (rule.operator) {
      case "=":
        return current === value;
      case "!=":
        return current !== value;
      case "<":
        return current < value;
      case "<=":
        return current <= value;
      case ">":
        return current > value;
      case ">=":
        return current >= value;
      default:
        return false;
    }
  }
  return rule.operator === "=" && current === value;
}

// The same predicate filters both returned rows and the count; no UI-only totals are fabricated.
function matchesFilter(record: TableDemoRecord, filter: Filter): boolean {
  const values = filter.rules.map((rule) =>
    "rules" in rule ? matchesFilter(record, rule) : matchesRule(record, rule),
  );
  return filter.combinator === "and" ? values.every(Boolean) : values.some(Boolean);
}

// Payload ownership stays with business code; the UI-only native field never enters a write.
export function createTableDemoWrite(
  record: TableDemoRecord,
  model: TableDemoModel,
): TableDemoWrite {
  return tableDemoWriteSchema.parse({
    recordId: record.id,
    expectedRevision: record.revision,
    changes: { name: model.name, budget: model.budget, enabled: model.enabled, memo: model.memo },
  });
}

// A per-page in-memory transport source, separate from native drafts and its real Query result cache.
export function createTableDemoFixture() {
  const session = crypto.randomUUID();
  const store = createStore<FixtureState>(() => ({
    records: {
      operations: createRecords("operations"),
      notifications: createRecords("notifications"),
    },
    absent: [],
    deleted: [],
    revoked: [],
    uncertain: [],
    result: "success",
    policy: "allow",
    lockUnconfirmed: true,
    failedReads: [],
    pendingWrites: [],
    waitingPolicies: 0,
    reads: 0,
    writes: 0,
    lastWrite: undefined,
    profileName: "Alex Morgan",
  }));
  const heldWrites = new Map<string, PromiseWithResolvers<void>>();
  const heldPolicies = new Set<PromiseWithResolvers<boolean>>();

  // Respect the requested query and correct only an out-of-range offset position.
  async function read(group: TableDemoGroup, raw: TableDemoInput): Promise<TableDemoPage> {
    const input = tableDemoSearchConfig.offsetInput.parse(raw);
    store.setState((state) => ({ reads: state.reads + 1 }));
    const state = store.getState();
    if (state.failedReads.includes(group)) {
      throw new Error("Simulated list read failure");
    }
    let records = state.records[group].filter(
      (record) => !state.absent.includes(record.id) && !state.deleted.includes(record.id),
    );
    if (input.q) {
      const keyword = input.q.toLowerCase();
      records = records.filter(
        (record) =>
          record.name.toLowerCase().includes(keyword) ||
          record.memo.toLowerCase().includes(keyword),
      );
    }
    const filter = input.filter;
    if (filter) {
      records = records.filter((record) => matchesFilter(record, filter));
    }
    const descending = input.sort.startsWith("-");
    const compare = (left: TableDemoRecord, right: TableDemoRecord) => {
      const value =
        input.sort === "budget" || input.sort === "-budget"
          ? (left.budget ?? -Infinity) - (right.budget ?? -Infinity)
          : left.name.localeCompare(right.name, "en");
      return (value || left.id.localeCompare(right.id, "en")) * (descending ? -1 : 1);
    };
    records.sort(compare);
    const total = records.length;
    const pageCount = Math.ceil(total / input.pageSize);
    const page = Math.min(input.page, Math.max(1, pageCount));
    return tableDemoSearchConfig.offsetOutput.parse({
      items: records.slice((page - 1) * input.pageSize, page * input.pageSize),
      pagination: {
        page,
        pageSize: input.pageSize,
        total,
        pageCount,
        hasNextPage: page < pageCount,
        hasPreviousPage: page > 1,
      },
    });
  }
  const queryPrefix = (group?: TableDemoGroup) =>
    group ? ["table-demo", session, group] : ["table-demo", session];
  const binding = (group: TableDemoGroup) =>
    defineTableConfig(tableDemoSearchConfig, {
      queryOptions: (input) => ({
        queryKey: [...queryPrefix(group), input],
        queryFn: () => read(group, input),
        placeholderData: keepPreviousData,
        staleTime: Infinity,
        retry: false,
      }),
    });

  // Native pending is held by this actual business Promise, completed only by the fixture tool.
  async function waitForWrite(owner: string, mode: TableDemoResult) {
    if (mode !== "delayed") {
      return;
    }
    const held = Promise.withResolvers<void>();
    heldWrites.set(owner, held);
    store.setState({ pendingWrites: [...heldWrites.keys()] });
    try {
      await held.promise;
    } finally {
      heldWrites.delete(owner);
      store.setState({ pendingWrites: [...heldWrites.keys()] });
    }
  }
  function setPhase(attempt: number, phase: WriteEvidence["phase"]) {
    store.setState((state) => ({
      lastWrite:
        state.lastWrite?.attempt === attempt ? { ...state.lastWrite, phase } : state.lastWrite,
    }));
  }
  function updateRecord(
    group: TableDemoGroup,
    id: string,
    update: (record: TableDemoRecord) => TableDemoRecord,
  ) {
    store.setState((state) => ({
      records: {
        ...state.records,
        [group]: state.records[group].map((record) => (record.id === id ? update(record) : record)),
      },
    }));
  }

  // Dispatch and acknowledgement are distinct, including an unconfirmed reply after a possible commit.
  async function write(
    group: TableDemoGroup,
    raw: TableDemoWrite,
  ): Promise<TableDemoRecord | false> {
    const payload = tableDemoWriteSchema.parse(raw);
    const { result: mode } = store.getState();
    const attempt = store.getState().writes + 1;
    store.setState({
      writes: attempt,
      lastWrite: { attempt, owner: payload.recordId, payload, phase: "pending" },
    });
    await waitForWrite(payload.recordId, mode);
    const state = store.getState();
    const current = state.records[group].find((record) => record.id === payload.recordId);
    if (
      !current ||
      state.deleted.includes(payload.recordId) ||
      current.revision !== payload.expectedRevision
    ) {
      setPhase(attempt, "rejected");
      throw new TenonRemoteException(TENON_ERRORS.CONFLICT);
    }
    if (mode === "false") {
      setPhase(attempt, "refused");
      return false;
    }
    if (mode === "rejected") {
      setPhase(attempt, "rejected");
      throw new TenonRemoteException({
        ...TENON_ERRORS.BAD_REQUEST,
        data: { issues: [{ path: ["name"], code: VALIDATION_RULES.INVALID_VALUE.code }] },
      });
    }
    const acknowledged = { ...current, ...payload.changes, revision: current.revision + 1 };
    updateRecord(group, payload.recordId, () => acknowledged);
    if (mode === "unconfirmed") {
      store.setState((latest) => ({
        uncertain: [...new Set([...latest.uncertain, payload.recordId])],
      }));
      setPhase(attempt, "unconfirmed");
      throw new TenonCommunicationException("network");
    }
    if (mode === "filtered") {
      store.setState((latest) => ({ absent: [...new Set([...latest.absent, payload.recordId])] }));
    }
    if (mode === "postAck") {
      store.setState((latest) => ({ failedReads: [...new Set([...latest.failedReads, group])] }));
    }
    setPhase(attempt, "acknowledged");
    return acknowledged;
  }

  // The ordinary Form is independently protected and shares only the held transport controls.
  async function writeProfile(name: string): Promise<void> {
    const attempt = store.getState().writes + 1;
    store.setState({
      writes: attempt,
      lastWrite: { attempt, owner: "profile", payload: { name }, phase: "pending" },
    });
    await waitForWrite("profile", store.getState().result);
    store.setState({ profileName: name });
    setPhase(attempt, "acknowledged");
  }

  // This nonmutating policy is cancellable through the real cooperative coordinator's signal.
  async function checkPolicy(_target: unknown, signal: AbortSignal): Promise<boolean> {
    const mode = store.getState().policy;
    if (mode !== "wait") {
      return !signal.aborted && mode === "allow";
    }
    const held = Promise.withResolvers<boolean>();
    const abort = () => held.resolve(false);
    heldPolicies.add(held);
    store.setState({ waitingPolicies: heldPolicies.size });
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
    }
    try {
      return (await held.promise) && !signal.aborted;
    } finally {
      signal.removeEventListener("abort", abort);
      heldPolicies.delete(held);
      store.setState({ waitingPolicies: heldPolicies.size });
    }
  }

  return {
    store,
    session,
    read,
    write,
    writeProfile,
    checkPolicy,
    queryPrefix,
    bindings: { operations: binding("operations"), notifications: binding("notifications") },
    completeWrites() {
      for (const held of heldWrites.values()) {
        held.resolve();
      }
    },
    completePolicies(allowed: boolean) {
      for (const held of heldPolicies) {
        held.resolve(allowed);
      }
    },
    backgroundChange(group: TableDemoGroup, id: string) {
      updateRecord(group, id, (record) => ({
        ...record,
        budget: (record.budget ?? 0) + 10,
        revision: record.revision + 1,
      }));
    },
    setAbsent(id: string, absent: boolean) {
      store.setState((state) => ({
        absent: absent
          ? [...new Set([...state.absent, id])]
          : state.absent.filter((item) => item !== id),
      }));
    },
    setRevoked(id: string, revoked: boolean) {
      store.setState((state) => ({
        revoked: revoked
          ? [...new Set([...state.revoked, id])]
          : state.revoked.filter((item) => item !== id),
      }));
    },
    deleteRecord(id: string) {
      store.setState((state) => ({ deleted: [...new Set([...state.deleted, id])] }));
    },
    restoreRecord(id: string) {
      store.setState((state) => ({
        deleted: state.deleted.filter((item) => item !== id),
        absent: state.absent.filter((item) => item !== id),
        revoked: state.revoked.filter((item) => item !== id),
        uncertain: state.uncertain.filter((item) => item !== id),
      }));
    },
    recoverReads() {
      store.setState({ failedReads: [] });
    },
    releaseUncertainLocks() {
      store.setState({ uncertain: [] });
    },
  };
}
