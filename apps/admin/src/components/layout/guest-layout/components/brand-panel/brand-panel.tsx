import { cn } from "cn";
import { useTranslation } from "react-i18next";

import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { TenonWordmark } from "#/components/brand/tenon-wordmark/tenon-wordmark.tsx";
import type { GuestCompletion } from "#/hooks/use-guest-completion.ts";
import { useActivePagePath } from "#/hooks/use-page-tabs.ts";

import { useBrandCompletion } from "./hooks/use-brand-completion.ts";
import { useBrandIntro } from "./hooks/use-brand-intro.ts";

type BrandPanelProps = {
  // A completed guest write the panel decorates; the page's own result carries its status.
  completion?: GuestCompletion;
};

// Guest decoration never holds authentication or form interaction; it only follows a completed write.
export function BrandPanel({ completion }: BrandPanelProps) {
  const { t } = useTranslation(["auth"]);
  const identity = useBrandIntro();
  useBrandCompletion(identity, completion);
  // The rendered page, so a reset that opens sign-in never greets before it has left.
  const pagePath = useActivePagePath();
  const greets = completion !== undefined && pagePath === "/sign-in";
  return (
    <aside
      className="flex min-w-0 flex-col rounded-lg bg-tn-guest-panel p-8 text-tn-guest-panel-foreground max-lg:p-6 max-md:hidden"
      aria-hidden="true"
    >
      <div className="grid w-full flex-1 place-items-center pb-10">
        <div ref={identity} className="flex w-full flex-col items-center gap-6">
          {/* useBrandIntro and useBrandCompletion select these two classes to animate the lockup. */}
          <TenonMark
            variant="display"
            className="guest-hero-mark aspect-square h-auto w-64 max-w-[90%] overflow-visible max-lg:max-w-[84%]"
          />
          {/* A signed-in user's lettering hands over to the greeting in the same place. */}
          <div className="grid w-full place-items-center">
            <TenonWordmark
              className={cn(
                "guest-hero-wordmark col-start-1 row-start-1 h-auto w-43 max-w-[65%] transition-[opacity,translate] delay-500 duration-300 ease-in motion-reduce:transition-none",
                greets && "-translate-y-2.5 opacity-0",
              )}
            />
            <p
              className={cn(
                "col-start-1 row-start-1 text-2xl font-semibold transition-[opacity,translate] delay-700 duration-400 ease-out motion-reduce:transition-none",
                !greets && "translate-y-2.5 opacity-0",
              )}
            >
              {t("signIn.welcomeBack")}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
