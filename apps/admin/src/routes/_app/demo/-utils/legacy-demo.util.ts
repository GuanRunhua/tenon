import { redirect } from "@tanstack/react-router";

// Resolve old bookmarks before the menu parent picks its first child. Only known example
// anchors survive, and child routes (including their own search and hash) pass through.
export function redirectLegacyDemo(pathname: string, hash: string) {
  switch (pathname.replace(/\/$/, "")) {
    case "/demo/forms":
      switch (hash) {
        case "basic":
          throw redirect({ to: "/demo/forms/input", replace: true });
        case "select":
        case "autocomplete":
          throw redirect({ to: "/demo/forms/select", hash, replace: true });
        case "number":
        case "slider":
          throw redirect({ to: "/demo/forms/number", hash, replace: true });
        case "date":
        case "date-range":
        case "date-time":
        case "date-time-range":
        case "time":
          throw redirect({ to: "/demo/forms/date-time", hash, replace: true });
        case "tags":
        case "upload":
          throw redirect({ to: "/demo/forms/tags", hash, replace: true });
        case "cascader":
          throw redirect({ to: "/demo/forms/cascader", replace: true });
        case "dependencies":
          throw redirect({ to: "/demo/advanced-forms/dependencies", replace: true });
        case "list":
          throw redirect({ to: "/demo/advanced-forms/list", replace: true });
        case "steps":
          throw redirect({ to: "/demo/advanced-forms/steps", replace: true });
        case "overlay":
          throw redirect({ to: "/demo/advanced-forms/dialog", replace: true });
        default:
          throw redirect({ to: "/demo/advanced-forms/layout", replace: true });
      }
    case "/demo/table":
      throw redirect({ to: "/demo/table/row", search: true, replace: true });
    case "/demo/tree":
      throw redirect({
        to: hash === "tree-select" ? "/demo/tree/tree-select" : "/demo/tree/tree",
        replace: true,
      });
    case "/demo/display":
      switch (hash) {
        case "value-text":
          throw redirect({ to: "/demo/display/value-text", replace: true });
        case "empty-result":
          throw redirect({ to: "/demo/feedback/empty-result", replace: true });
        case "alert":
          throw redirect({ to: "/demo/feedback/alert", replace: true });
        default:
          throw redirect({ to: "/demo/display/descriptions", replace: true });
      }
    case "/demo/insights":
      switch (hash) {
        case "json":
          throw redirect({ to: "/demo/display/json", replace: true });
        case "charts":
          throw redirect({ to: "/demo/insights/charts", replace: true });
        case "statistic":
          throw redirect({ to: "/demo/insights/statistic", replace: true });
        default:
          throw redirect({ to: "/demo/display/timeline", replace: true });
      }
  }
}
