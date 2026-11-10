import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { useSidebar } from "#/components/ui/sidebar.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { isNavigationEntryCurrent } from "#/lib/utils/navigation-projection.util.ts";

import { useAppFrame } from "../../hooks/use-app-frame.ts";

export function NavigationRail() {
  const { t } = useTranslation(["common"]);
  const frame = useAppFrame();
  const { open } = useSidebar();
  return (
    <div className="app-navigation-rail flex min-w-0 flex-col gap-1" data-expanded={open}>
      {frame.projection.railEntries.map((entry) => {
        const selected =
          entry.id ===
          (frame.projection.isSecondaryRail
            ? frame.projection.selectedSecondaryId
            : frame.projection.selectedPrimaryId);
        const current = isNavigationEntryCurrent(entry, frame.matchedIds);
        let expanded = selected && (frame.isPanelPinned || frame.isPanelFloating);
        if (frame.layout.navigationMode === "top-hybrid-sidebar-first") {
          expanded = selected && frame.projection.headerEntries.length > 0;
        }
        const currentKind = entry.children.length ? "true" : "page";
        const content = (
          <>
            <entry.icon aria-hidden="true" className="size-4.5 shrink-0" />
            <span className="app-rail-label">{t(entry.title)}</span>
          </>
        );
        return (
          <Tooltip key={entry.id}>
            <TooltipTrigger
              data-nav-entry={entry.id}
              aria-label={t(entry.title)}
              data-current-trail={current || undefined}
              aria-current={current ? currentKind : undefined}
              data-browsed={selected || undefined}
              className="app-rail-entry"
              render={
                entry.children.length ? (
                  <Button
                    type="button"
                    variant="ghost"
                    aria-expanded={expanded}
                    onClick={(event) =>
                      frame.browseEntry(
                        entry,
                        event.currentTarget,
                        frame.projection.isSecondaryRail,
                      )
                    }
                  />
                ) : (
                  <Link
                    to={entry.to ?? "/"}
                    activeOptions={{ exact: true }}
                    aria-current={current ? "page" : undefined}
                    onClick={frame.closeFloating}
                  />
                )
              }
            >
              {content}
            </TooltipTrigger>
            <TooltipContent
              side="right"
              data-appearance-region={frame.sideRegion}
              className={frame.sideRegion === "dark" ? "dark" : undefined}
              style={{ colorScheme: frame.sideRegion }}
            >
              {t(entry.title)}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
