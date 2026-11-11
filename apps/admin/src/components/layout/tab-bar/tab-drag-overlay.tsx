import { RiCloseLine } from "@remixicon/react";
import { motion } from "motion/react";
import { createPortal } from "react-dom";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { useActivePagePath, usePageTabs } from "#/hooks/use-page-tabs.ts";
import { TAB_OPEN_DURATION_S } from "#/lib/constants/tabs.constants.ts";

import type { TabDrag } from "./hooks/use-tab-drag.ts";

type TabDragOverlayProps = { drag: TabDrag };

// The visual copy is outside every scrolling ancestor and contributes no duplicate accessible control.
// Reduced motion never reaches the settling phase: the drag hook clears the overlay on release.
export function TabDragOverlay({ drag }: TabDragOverlayProps) {
  const config = useTenonConfig();
  const activePath = useActivePagePath();
  const { overlay } = drag;
  const { setOverlayElement, finishDrop } = drag.actions;
  const hasDraft = usePageTabs((state) =>
    overlay ? state.draftPaths.includes(overlay.tab.path) : false,
  );
  if (!overlay) {
    return null;
  }
  const content = (
    <>
      <span className="page-tab-overlay-label">
        {hasDraft && <span aria-hidden="true" className="page-tab-draft" />}
        {overlay.tab.title}
      </span>
      <span className="page-tab-overlay-close">
        <RiCloseLine aria-hidden="true" className="size-4" />
      </span>
    </>
  );
  return createPortal(
    overlay.phase === "dragging" ? (
      <div
        key={`drag-${overlay.token}`}
        ref={setOverlayElement}
        aria-hidden="true"
        data-tab-overlay={overlay.tab.path}
        data-tab-style={config.layout.tabStyle}
        data-active={overlay.tab.path === activePath}
        className="page-tab-overlay"
        style={{
          width: overlay.width,
          height: overlay.height,
          transform: `translate3d(${overlay.left}px, ${overlay.top}px, 0)`,
        }}
      >
        {content}
      </div>
    ) : (
      <motion.div
        key={`settle-${overlay.token}`}
        ref={setOverlayElement}
        aria-hidden="true"
        data-tab-overlay={overlay.tab.path}
        data-tab-style={config.layout.tabStyle}
        data-active={overlay.tab.path === activePath}
        className="page-tab-overlay"
        style={{ width: overlay.width, height: overlay.height }}
        initial={{ x: overlay.left, y: overlay.top }}
        animate={{ x: overlay.targetLeft, y: overlay.targetTop }}
        transition={{ duration: TAB_OPEN_DURATION_S, ease: "easeOut" }}
        onAnimationComplete={() => finishDrop(overlay.token)}
      >
        {content}
      </motion.div>
    ),
    document.body,
  );
}
