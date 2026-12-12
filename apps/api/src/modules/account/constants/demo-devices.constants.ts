import type { AccountSession } from "@tenon/contracts/schemas";

// These IDs and timestamps are examples, never real sessions or session references.
export const DEMO_DEVICES = {
  items: [
    {
      id: "de000000-0000-4000-8000-00000000b001",
      ipAddress: "192.0.2.12",
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
      createdAt: "2026-11-20T09:00:00.000Z",
      lastActiveAt: "2026-12-10T11:00:00.000Z",
      isCurrent: true,
    },
    {
      id: "de000000-0000-4000-8000-00000000b002",
      ipAddress: "198.51.100.24",
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      createdAt: "2026-11-23T14:30:00.000Z",
      lastActiveAt: "2026-12-08T13:15:00.000Z",
      isCurrent: false,
    },
  ],
} satisfies { items: AccountSession[] };
