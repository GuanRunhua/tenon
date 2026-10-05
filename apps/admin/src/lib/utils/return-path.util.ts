import { PATH_PARSING_ORIGIN } from "#/lib/constants/navigation.constants.ts";

const GUEST_PATHS = new Set(["/sign-in", "/password-setup", "/forgot-password", "/reset-password"]);

// A return location comes from the URL, so only a same-origin application path is followed.
// Guest pages are excluded because a signed-in account would be sent straight back.
export function parseApplicationPath(value: unknown) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  ) {
    return undefined;
  }
  const url = new URL(value, PATH_PARSING_ORIGIN);
  // Dot segments can still resolve to a "//host" path. The router matches paths
  // case-insensitively and ignores a trailing slash, so guest paths are compared the same way.
  const routePath = url.pathname.toLowerCase().replace(/\/+$/, "");
  if (
    url.origin !== PATH_PARSING_ORIGIN ||
    url.pathname.startsWith("//") ||
    GUEST_PATHS.has(routePath)
  ) {
    return undefined;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

// Authentication preserves its existing Home fallback while other callers can reject invalid input.
export function getSafeReturnPath(value: unknown) {
  return parseApplicationPath(value) ?? "/";
}
