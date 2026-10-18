import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import { useMinuteTime } from "#/hooks/use-minute-time.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";

import { createWatermarkTile } from "./utils/watermark-tile.util.ts";

// Generated presentation never enters preferences: the local date and minute, such as 2026-10-12 00:08.
function formatLocalMinute(minute: number) {
  const date = new Date(minute);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Body ownership avoids transformed frame ancestors; difference blending adapts to each real backdrop.
export function Watermark() {
  const canSave = usePreferences((state) => state.canSave);
  const accountId = usePreferences((state) => state.accountId);
  const config = useTenonConfig();
  const { account } = useCurrentAccount();
  const isEligible = canSave && account?.id === accountId && !account?.isPasswordSetupRequired;
  const isActive = isEligible && config.components.watermark.isEnabled;
  const time = formatLocalMinute(useMinuteTime(isActive && config.components.watermark.hasTime));
  const lines = [
    ...config.components.watermark.text.split(/\r\n|\r|\n/),
    ...(config.components.watermark.hasAccountName && account?.name.trim() ? [account.name] : []),
    ...(config.components.watermark.hasTime ? [time] : []),
  ];
  const text = lines.join("\n");
  const overlayRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    if (!isActive || !text.trim() || !overlay) {
      return;
    }
    function render() {
      const tile = createWatermarkTile(
        text.split("\n"),
        getComputedStyle(document.documentElement).fontFamily || "sans-serif",
      );
      if (tile && overlay) {
        overlay.style.backgroundImage = `url("${tile.url}")`;
        overlay.style.backgroundSize = `${tile.width}px ${tile.height}px`;
      }
    }
    render();
    document.fonts?.addEventListener("loadingdone", render);
    return () => document.fonts?.removeEventListener("loadingdone", render);
  }, [isActive, text, config.tokens.typography.fontFamily]);
  if (!isActive || !text.trim()) {
    return null;
  }
  return createPortal(
    <div
      ref={overlayRef}
      data-app-watermark=""
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-2147483647 bg-repeat opacity-12 mix-blend-difference forced-color-adjust-none select-none"
    />,
    document.body,
  );
}
