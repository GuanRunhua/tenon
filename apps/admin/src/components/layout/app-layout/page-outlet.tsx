import { Outlet } from "@tanstack/react-router";
import { useState } from "react";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

const ENTRY_CLASSES = {
  none: "",
  fade: "animate-in fade-in",
  "fade-up": "animate-in fade-in slide-in-from-bottom-1",
  "fade-scale": "animate-in fade-in zoom-in-98",
} satisfies Record<LayoutPreferences["pageTransition"], string>;

// A route/refresh mounts this boundary once; later preference changes cannot replay its entry, so it
// reads the preference once instead of subscribing to every appearance change. The page pads
// itself; a filling page container stretches this outlet through the stylesheet.
export function PageOutlet() {
  const config = useTenonConfig();
  const [transition] = useState(() => config.layout.pageTransition);
  return (
    <div
      data-page-transition={transition}
      className={cn(
        "app-page-outlet duration-150 ease-out motion-reduce:animate-none",
        ENTRY_CLASSES[transition],
      )}
    >
      <Outlet />
    </div>
  );
}
