import { useMatch, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { isAuthorized } from "@tenon/contracts/permissions";
import type { Authorization } from "@tenon/contracts/permissions";

import { CAN_MODE } from "./constants/can-mode.constants.ts";

type CanProps = {
  children: ReactNode;
  fallback?: ReactNode;
  mode?: (typeof CAN_MODE)[keyof typeof CAN_MODE];
} & (
  | { condition: boolean; authorization?: Authorization }
  | { authorization: Authorization; condition?: boolean }
);

// Plain boolean rendering never needs a router; authorization has its own hook-owning branch.
export function Can(props: CanProps) {
  if (props.authorization !== undefined) {
    return <AuthorizedCan {...props} authorization={props.authorization} />;
  }
  if (props.condition === undefined) {
    return null;
  }
  return props.condition === true ? props.children : (props.fallback ?? null);
}

// Unsupported authorization usage fails closed, including outside a RouterProvider.
function AuthorizedCan(props: CanProps & { authorization: Authorization }) {
  const router = useRouter({ warn: false });
  return router ? <ContextualCan {...props} /> : (props.fallback ?? null);
}

// Only supplied operands participate: false is a condition, whereas undefined is absent.
function ContextualCan({
  authorization,
  condition,
  children,
  fallback = null,
  mode = CAN_MODE.AND,
}: CanProps & { authorization: Authorization }) {
  const match = useMatch({ from: "/_app", shouldThrow: false });
  const context = match?.context;
  if (!context) {
    return fallback;
  }
  const hasAuthorization = isAuthorized(
    { ability: context.ability, isSuperAdmin: context.me.isSuperAdmin },
    authorization,
  );
  let isAllowed = hasAuthorization;
  if (condition !== undefined) {
    isAllowed =
      mode === CAN_MODE.OR ? hasAuthorization || condition : hasAuthorization && condition;
  }
  return isAllowed ? children : fallback;
}
