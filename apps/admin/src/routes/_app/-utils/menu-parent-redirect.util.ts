import { redirect } from "@tanstack/react-router";
import type { RegisteredRouter, RouteIds } from "@tanstack/react-router";

import { findMenuParentPage } from "#/lib/utils/navigation.util.ts";
import type { NavRoute } from "#/lib/utils/navigation.util.ts";
import type { defineAbilityFor } from "@tenon/contracts/permissions";

type AppRouteId = RouteIds<RegisteredRouter["routeTree"]>;

type MenuParentRedirectOptions = {
  matches: readonly { routeId: AppRouteId; pathname: string }[];
  routes: readonly NavRoute[];
  ability: ReturnType<typeof defineAbilityFor>;
};

// A menu parent has no page of its own, so its address, unless it shows a visible overview, is
// replaced by the first page the account sees under it, in menu order. With none visible, it returns
// the parent's route ID for the app layout's loader to show the 404 at; any other address passes
// through.
export function redirectFromMenuParent({
  matches,
  routes,
  ability,
}: MenuParentRedirectOptions): AppRouteId | undefined {
  const leaf = matches.at(-1);
  if (!leaf) {
    return undefined;
  }
  // The parent, pathless layouts below it and its overview all match the parent's address; an
  // index route's pathname alone ends with a slash.
  const address = leaf.pathname.replace(/\/$/, "");
  const atAddress = matches.filter((match) => match.pathname.replace(/\/$/, "") === address);
  const target = findMenuParentPage(
    routes,
    ability,
    atAddress.map((match) => match.routeId),
  );
  if (!target) {
    return undefined;
  }
  if (target.page !== null) {
    throw redirect({ to: target.page, replace: true });
  }
  return atAddress.find((match) => match.routeId === target.parentId)?.routeId;
}
