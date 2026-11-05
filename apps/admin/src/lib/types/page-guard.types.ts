// Navigation locations retain Router parsing and search semantics before route validation.
export type PageGuardLocation = {
  href: string;
  pathname: string;
  routeId: string;
  search: Record<string, unknown>;
};

export type PageGuardTarget =
  | { kind: "navigation"; current: PageGuardLocation; next: PageGuardLocation }
  | { kind: "refresh" | "local" };

// Owners expose identities and revisions; native Forms retain their values and errors.
export type PageGuardState = {
  session: object;
  revision: number;
  interactionRevision: number;
  isDirty: boolean;
  isPending: boolean;
};

export type PageGuardOwner = {
  // The shared prompt names no owner; a name only labels a hand-built owner.
  name?: string;
  read: () => PageGuardState;
  discard: () => void;
  affects?: (target: PageGuardTarget) => boolean;
  // Whether its unsaved input can stay with its page tab right now instead of being discarded.
  // Owners without it, such as overlays and hand-built owners, always ask.
  canRetain?: () => boolean;
};

// How page tabs treat one navigation: whether a dirty owner that can retain its input keeps it
// with its tab, and whether closing that tab has already accepted discarding such input.
export type PageGuardDeparture = { canRetain: boolean; isDiscardAccepted: boolean };

export type PageGuardPolicy = (target: PageGuardTarget, signal: AbortSignal) => Promise<boolean>;

// Refresh preparation can read data, but guard approval must survive until the real remount.
export type PageRefreshGuard = {
  confirm: () => Promise<boolean>;
  isCurrent: () => boolean;
  accept: () => boolean;
  release: () => void;
};
