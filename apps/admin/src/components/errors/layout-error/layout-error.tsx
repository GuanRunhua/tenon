import type { ErrorComponentProps } from "@tanstack/react-router";

import { RouteError } from "#/components/errors/route-error/route-error.tsx";

// A layout's own failure, such as loading the account in `beforeLoad`, replaces the whole page
// with no layout around it, so this supplies the page's `main` and margin.
export function LayoutError(props: ErrorComponentProps) {
  return (
    <main className="p-6">
      <RouteError {...props} />
    </main>
  );
}
