import { Outlet } from "@tanstack/react-router";
import { useState } from "react";

import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

import { AppBreadcrumb } from "./app-breadcrumb.tsx";
import { useAppFrame } from "./hooks/use-app-frame.ts";

const ENTRY_CLASSES = {
  none: "",
  fade: "animate-in fade-in",
  "fade-up": "animate-in fade-in slide-in-from-bottom-1",
  "fade-scale": "animate-in fade-in zoom-in-98",
} satisfies Record<LayoutPreferences["pageTransition"], string>;

// A route/refresh mounts this boundary once; later preference changes cannot replay its entry, so it
// reads the preference once instead of subscribing to every appearance change.
export function PageContent() {
  const frame = useAppFrame();
  const [transition] = useState(() => getAppearanceSnapshot().appearance.layout.pageTransition);
  return (
    <div
      data-page-transition={transition}
      className={cn(
        "p-4 duration-150 ease-out motion-reduce:animate-none md:p-6",
        ENTRY_CLASSES[transition],
      )}
    >
      {!frame.isMobile &&
        frame.layout.breadcrumb &&
        frame.projection.breadcrumbPlacement === "content" && (
          <div className="mb-3">
            <AppBreadcrumb />
          </div>
        )}
      <Outlet />
    </div>
  );
}
