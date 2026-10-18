import { Switch } from "@base-ui/react/switch";
import { RiRefreshLine } from "@remixicon/react";
import { useRef } from "react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { Button } from "#/components/ui/button.tsx";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { THEME_TRANSITION_DURATION } from "#/lib/constants/appearance.constants.ts";

const THEME_TOGGLE_STYLE: CSSProperties & Record<"--theme-duration", string> = {
  "--theme-duration": `${THEME_TRANSITION_DURATION}ms`,
};

// The shared switch preserves keyboard focus while previewing and saving an explicit light/dark choice.
export function ThemeToggle() {
  const { t } = useTranslation(["common"]);
  const preferences = usePreferences((state) => state.preferences);
  const isChanging = usePreferences((state) => state.isChanging);
  const failure = usePreferences((state) => state.failure);
  const isDark = useTenonConfig().themeMode === "dark";
  const { update } = usePreferenceEditor();
  const ref = useRef<HTMLElement>(null);
  const isReloadRequired = failure !== undefined && failure.kind !== "rejected";
  let tip = t("appearance.darkMode");
  if (preferences.themeMode === "system") {
    tip = t(isDark ? "appearance.systemDark" : "appearance.systemLight");
  }
  return (
    <div className="flex shrink-0 items-center gap-1">
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger
            render={
              <Switch.Root
                ref={ref}
                nativeButton
                render={<button type="button" aria-label={t("appearance.darkMode")} />}
                className="theme-toggle"
                style={THEME_TOGGLE_STYLE}
                checked={isDark}
                readOnly={isChanging || isReloadRequired}
                aria-disabled={isChanging || isReloadRequired}
                aria-description={preferences.themeMode === "system" ? tip : undefined}
                aria-busy={isChanging}
                onCheckedChange={(isChecked) => {
                  const rect = ref.current?.getBoundingClientRect();
                  void update(
                    { themeMode: isChecked ? "dark" : "light" },
                    {
                      kind: isChecked ? "expand" : "shrink",
                      origin: rect
                        ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
                        : undefined,
                    },
                  );
                }}
              />
            }
          >
            <span className="theme-toggle-track" aria-hidden="true">
              <span className="theme-toggle-sun">
                <span className="theme-toggle-moon">
                  <span className="theme-toggle-crater" />
                  <span className="theme-toggle-crater" />
                  <span className="theme-toggle-crater" />
                </span>
              </span>
              <svg
                className="theme-toggle-stars"
                viewBox="0 0 26 22"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M5 3l.7 1.6L7.3 5.3 5.7 6 5 7.6 4.3 6 2.7 5.3l1.6-.7z" />
                <circle cx="12" cy="4" r=".9" />
                <circle cx="19" cy="7" r="1.1" />
                <path d="M15.5 11.5l.5 1.1 1.1.5-1.1.5-.5 1.1-.5-1.1-1.1-.5 1.1-.5z" />
                <circle cx="8" cy="11" r=".8" />
                <circle cx="23" cy="2.5" r=".7" />
              </svg>
              <span className="theme-toggle-clouds" />
            </span>
          </TooltipTrigger>
          <TooltipContent className="theme-tooltip">{tip}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      {isReloadRequired && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("navigation.reload")}
          className="size-9 pointer-coarse:size-11"
          onClick={() => window.location.reload()}
        >
          <RiRefreshLine aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
