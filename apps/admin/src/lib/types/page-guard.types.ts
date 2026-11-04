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
};

export type PageGuardPolicy = (target: PageGuardTarget, signal: AbortSignal) => Promise<boolean>;

// Refresh preparation can read data, but guard approval must survive until the real remount.
export type PageRefreshGuard = {
  confirm: () => Promise<boolean>;
  isCurrent: () => boolean;
  accept: () => boolean;
  release: () => void;
};
