import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { usePageGuardScope } from "./use-page-guard.ts";

// Protected consumers must use the public page environment rather than a private fallback scope.
function ProtectedConsumer() {
  usePageGuardScope();
  return null;
}

it("reports a clear integration error when page protection has no ambient provider", () => {
  expect(() => renderToStaticMarkup(<ProtectedConsumer />)).toThrow(
    "Page protection requires PageGuardProvider inside PageTabsProvider",
  );
});
