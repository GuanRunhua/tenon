import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { TenonWordmark } from "#/components/brand/tenon-wordmark/tenon-wordmark.tsx";

import { useBrandIntro } from "./hooks/use-brand-intro.ts";

// Guest decoration stays independent of authentication and form interaction.
export function BrandPanel() {
  const identity = useBrandIntro();
  return (
    <aside className="guest-brand-panel" aria-hidden="true">
      <div className="guest-brand-header">
        <TenonMark className="size-6 shrink-0" />
        <TenonWordmark className="h-4 w-[61px] shrink-0" />
      </div>
      <div className="guest-emblem-stage">
        <div ref={identity} className="guest-hero-lockup">
          <TenonMark variant="display" className="guest-hero-mark" />
          <TenonWordmark className="guest-hero-wordmark" />
        </div>
      </div>
    </aside>
  );
}
