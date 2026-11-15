import { cn } from "cn";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { Button } from "#/components/ui/button.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { REDUCED_MOTION_QUERY } from "#/lib/constants/appearance.constants.ts";
import {
  getPageTransitionAnimations,
  pickPageTransitionEffect,
} from "#/lib/utils/page-transition.util.ts";
import type { PageTransitionEffect } from "#/lib/utils/page-transition.util.ts";

import { useSettingsPanel } from "../../../../hooks/use-settings-panel.ts";

// This isolated example shares page keyframes, never document snapshots or preference writes.
export function PageEntryPreview() {
  const { t } = useTranslation(["common"]);
  const effect = useTenonConfig().layout.pageTransition;
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY);
  const panel = useSettingsPanel();
  const viewport = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLDivElement>(null);
  const active = useRef<{ animations: Animation[] } | undefined>(undefined);
  const previousEffect = useRef<PageTransitionEffect>("fade");

  // Retire only this playback's handles; the example always rests with its next page visible.
  const stop = useCallback(() => {
    const run = active.current;
    active.current = undefined;
    run?.animations.forEach((animation) => animation.cancel());
    if (previous.current) {
      previous.current.hidden = true;
    }
  }, []);
  useEffect(() => {
    stop();
    return stop;
  }, [effect, reduced, panel.isActive, stop]);

  function play() {
    stop();
    const oldPage = previous.current;
    const newPage = next.current;
    if (
      !panel.isActive ||
      reduced ||
      effect === "none" ||
      !oldPage ||
      !newPage ||
      !viewport.current ||
      typeof newPage.animate !== "function"
    ) {
      return;
    }
    const bounds = viewport.current.getBoundingClientRect();
    const frame = {
      width: bounds.width,
      top: 0,
      bottom: bounds.height,
      x: bounds.width / 2,
      y: bounds.height / 2,
    };
    const selected =
      effect === "random" ? pickPageTransitionEffect(previousEffect.current) : effect;
    previousEffect.current = selected;
    const animation = getPageTransitionAnimations(selected, false, frame, frame);
    const run: { animations: Animation[] } = { animations: [] };
    active.current = run;
    const finish = () => {
      if (active.current === run) {
        stop();
      }
    };
    // A failed native animation still restores the example; superseded microtasks create no work.
    void Promise.resolve()
      .then(() => {
        if (active.current !== run) {
          return;
        }
        oldPage.hidden = false;
        run.animations.push(oldPage.animate(animation.exit.keyframes, animation.exit.options));
        run.animations.push(newPage.animate(animation.enter.keyframes, animation.enter.options));
        return Promise.allSettled(run.animations.map((item) => item.finished));
      })
      .then(finish, finish);
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium">{t("settings.transitionPreview")}</span>
        <Button type="button" variant="outline" size="sm" disabled={!panel.isActive} onClick={play}>
          {t("settings.playTransition")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {t(`settings.transitionDescriptions.${effect}`)}
      </p>
      <div className="overflow-hidden rounded-lg border bg-popover" aria-hidden="true">
        <div className="h-5 bg-muted px-2.5 py-1.75">
          <span className="block h-1.5 w-1/4 rounded-xs bg-muted-foreground opacity-35" />
        </div>
        <div ref={viewport} className="relative isolate h-25 overflow-hidden">
          {(["previous", "next"] as const).map((value) => (
            <div
              key={value}
              ref={value === "previous" ? previous : next}
              hidden={value === "previous"}
              className="absolute inset-0 grid content-start gap-2.5 bg-popover p-3"
              data-example={value}
            >
              <span className="text-xs font-medium">
                {t(value === "previous" ? "settings.previewFirstPage" : "settings.previewNextPage")}
              </span>
              <span
                className={cn(
                  "h-2 rounded-xs bg-tn-brand-solid/25",
                  value === "previous" && "w-4/5",
                )}
              />
              <span
                className={cn(
                  "h-2 rounded-xs bg-muted-foreground/14",
                  value === "previous" ? "w-4/5" : "w-7/10",
                )}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
