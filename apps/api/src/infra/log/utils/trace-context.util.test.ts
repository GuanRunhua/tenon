import { expect, it } from "vite-plus/test";

import { createTraceparent, getTraceId } from "./trace-context.util.ts";

const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
const PARENT_ID = "00f067aa0ba902b7";

// Reads the trace ID that a request with this traceparent, or none, would log.
function readTraceId(traceparent?: string) {
  return getTraceId(new Headers(traceparent === undefined ? {} : { traceparent }));
}

it("continues the trace of a valid version 00 header and of a later version with extra fields", () => {
  expect(readTraceId(`00-${TRACE_ID}-${PARENT_ID}-01`)).toBe(TRACE_ID);
  expect(readTraceId(`00-${TRACE_ID}-${PARENT_ID}-00`)).toBe(TRACE_ID);
  expect(readTraceId(`01-${TRACE_ID}-${PARENT_ID}-01`)).toBe(TRACE_ID);
  expect(readTraceId(`cc-${TRACE_ID}-${PARENT_ID}-01-future`)).toBe(TRACE_ID);
});

it("starts a new trace for a missing or invalid header", () => {
  const invalid = [
    undefined,
    "",
    `ff-${TRACE_ID}-${PARENT_ID}-01`,
    `00-${TRACE_ID.toUpperCase()}-${PARENT_ID}-01`,
    `00-${"0".repeat(32)}-${PARENT_ID}-01`,
    `00-${TRACE_ID}-${"0".repeat(16)}-01`,
    `00-${TRACE_ID}-${PARENT_ID}-01-extra`,
    `00-${TRACE_ID.slice(1)}-${PARENT_ID}-01`,
    `00-${TRACE_ID}-${PARENT_ID}0-01`,
    `00-${TRACE_ID}-${PARENT_ID}-1`,
    `01-${TRACE_ID}-${PARENT_ID}-01x`,
  ];
  expect(invalid).toHaveLength(11);
  const generated = invalid.map(readTraceId);
  for (const traceId of generated) {
    expect(traceId).toMatch(/^[\da-f]{32}$/);
    expect(traceId).not.toBe(TRACE_ID);
  }
  expect(new Set(generated).size).toBe(invalid.length);
});

it("builds a valid version 00 traceparent that carries the trace ID", () => {
  const traceparent = createTraceparent(TRACE_ID);
  expect(traceparent).toMatch(new RegExp(`^00-${TRACE_ID}-[\\da-f]{16}-01$`));
  expect(traceparent).not.toBe(createTraceparent(TRACE_ID));
  expect(readTraceId(traceparent)).toBe(TRACE_ID);
});
