import { Popover } from "@base-ui/react/popover";
import { RiPushpinLine, RiUnpinLine } from "@remixicon/react";
import type { CSSProperties } from "react";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";

import { SideTree } from "../../app-sidebar.tsx";
import { useAppFrame, useFrameGeometry } from "../../hooks/use-app-frame.ts";
import { NavHoverSurface } from "../nav-hover-surface/nav-hover-surface.tsx";

export function Subpanel() {
  const { t } = useTranslation(["common"]);
  const frame = useAppFrame();
  const floatGap = useFrameGeometry((geometry) => geometry.floatGap);
  const popupRef = useRef<HTMLDivElement>(null);
  const dismissalReason = useRef<string | undefined>(undefined);
  const needsPinnedFocus = useRef(false);
  useLayoutEffect(() => {
    if (frame.isPanelFloating) {
      dismissalReason.current = undefined;
      needsPinnedFocus.current = false;
    } else if (frame.isPanelPinned && needsPinnedFocus.current) {
      // The primitive retired its popup before the replacement panel/anchor finished committing.
      needsPinnedFocus.current = false;
      frame.getPanelFocusTarget()?.focus({ preventScroll: true });
    }
  }, [frame]);
  const { update, isPreviewing } = usePreferenceEditor();
  if (frame.isMobile || !frame.projection.panelItems.length) {
    return null;
  }
  const primary = frame.projection.primaryEntries.find(
    (entry) => entry.id === frame.projection.selectedPrimaryId,
  );
  const title = frame.projection.isSecondaryRail
    ? frame.projection.railEntries.find(
        (entry) => entry.id === frame.projection.selectedSecondaryId,
      )?.title
    : primary?.title;
  const content = (
    <>
      <div className="flex flex-none items-center gap-2 px-3 py-2">
        <span className="min-w-0 flex-1 font-medium wrap-break-word">{title && t(title)}</span>
        {frame.isWide && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t(
              frame.isPanelPinned ? "navigation.unpinSubmenu" : "navigation.pinSubmenu",
            )}
            aria-pressed={frame.isPanelPinned}
            aria-disabled={isPreviewing || frame.isChanging || undefined}
            disabled={frame.isRecoveryRequired}
            onClick={() => {
              if (isPreviewing || frame.isChanging || frame.isRecoveryRequired) {
                return;
              }
              if (frame.isPanelPinned) {
                frame.openFloating();
              }
              void update(
                { layout: { isSubpanelPinned: !frame.layout.isSubpanelPinned } },
                { kind: "immediate" },
              );
            }}
          >
            {frame.isPanelPinned ? (
              <RiUnpinLine aria-hidden="true" />
            ) : (
              <RiPushpinLine aria-hidden="true" />
            )}
          </Button>
        )}
      </div>
      <nav
        aria-label={t("navigation.submenu")}
        className="relative isolate min-h-0 overflow-auto overscroll-contain px-3 pt-1 pb-3"
      >
        <SideTree
          isFullTree
          sections={[
            { id: primary?.sectionId ?? "system", items: [...frame.projection.panelItems] },
          ]}
          matchedIds={frame.matchedIds}
        />
        <NavHoverSurface />
      </nav>
    </>
  );
  const regionClass = frame.sideRegion === "dark" ? "dark" : "";
  const popupStyle: CSSProperties & Record<`--${string}`, string> = {
    colorScheme: frame.sideRegion,
    "--subpanel-stored-width": `${frame.layout.subpanelWidth}px`,
  };
  if (frame.isPanelPinned) {
    return (
      <div className="app-subpanel-reservation">
        <aside
          data-app-subpanel=""
          data-pinned="true"
          data-appearance-region={frame.sideRegion}
          className={`app-subpanel app-subpanel-pinned ${regionClass}`}
          style={{ colorScheme: frame.sideRegion }}
        >
          {content}
        </aside>
      </div>
    );
  }
  return (
    <Popover.Root
      open={frame.isPanelFloating}
      onOpenChange={(open, details) => {
        if (
          !open &&
          !(
            details.event?.target instanceof Node &&
            frame.panelAnchor?.contains(details.event.target)
          )
        ) {
          dismissalReason.current = details.reason;
          frame.closeFloating();
        }
      }}
    >
      <Popover.Portal>
        <Popover.Positioner
          anchor={frame.panelAnchor}
          side="right"
          align="start"
          sideOffset={floatGap}
          className="z-(--tn-z-subpanel)"
          collisionPadding={floatGap}
        >
          <Popover.Popup
            ref={popupRef}
            aria-label={t(title ?? "navigation.submenu")}
            data-app-subpanel=""
            data-pinned="false"
            data-appearance-region={frame.sideRegion}
            className={`app-subpanel app-subpanel-floating ${regionClass}`}
            style={popupStyle}
            finalFocus={() => {
              const active = document.activeElement;
              if (
                active instanceof HTMLElement &&
                active.isConnected &&
                active !== document.body &&
                active !== frame.panelAnchor &&
                !popupRef.current?.contains(active)
              ) {
                return false;
              }
              if (dismissalReason.current === "escape-key") {
                return frame.getPanelFocusTarget() ?? false;
              }
              // Preserve only primitive-owned focus; the commit checks actual configured pinning.
              needsPinnedFocus.current =
                dismissalReason.current !== "outside-press" &&
                dismissalReason.current !== "focus-out";
              // A pinned replacement consumes this in the same commit; a later pin must not steal focus.
              queueMicrotask(() => {
                needsPinnedFocus.current = false;
              });
              return false;
            }}
          >
            {content}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
