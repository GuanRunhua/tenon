// A plain object read from untrusted or loosely typed data, such as a form error map or JSON.
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
