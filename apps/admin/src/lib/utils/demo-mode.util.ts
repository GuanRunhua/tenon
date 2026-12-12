// The Admin build selects the visitor experience. The API independently enforces read access.
export function isDemoMode() {
  return import.meta.env.MODE === "demo";
}

export class DemoReadOnlyError extends Error {}
