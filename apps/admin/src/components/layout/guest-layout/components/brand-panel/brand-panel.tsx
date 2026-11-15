import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { TenonWordmark } from "#/components/brand/tenon-wordmark/tenon-wordmark.tsx";

import { useBrandIntro } from "./hooks/use-brand-intro.ts";

// Guest decoration stays independent of authentication and form interaction.
export function BrandPanel() {
  const identity = useBrandIntro();
  return (
    <aside
      className="flex min-w-0 flex-col items-start rounded-lg bg-tn-guest-panel p-8 text-tn-guest-panel-foreground max-lg:p-6 max-md:hidden"
      aria-hidden="true"
    >
      <div className="flex items-center gap-3">
        <TenonMark className="size-6 shrink-0" />
        <TenonWordmark className="h-4 w-[61px] shrink-0" />
      </div>
      <div className="grid w-full flex-1 place-items-center pb-10">
        <div ref={identity} className="flex w-full flex-col items-center gap-6">
          {/* useBrandIntro selects these two classes to animate the lockup. */}
          <TenonMark
            variant="display"
            className="guest-hero-mark aspect-square h-auto w-64 max-w-[90%] overflow-visible max-lg:max-w-[84%]"
          />
          <TenonWordmark className="guest-hero-wordmark h-auto w-43 max-w-[65%]" />
        </div>
      </div>
    </aside>
  );
}
