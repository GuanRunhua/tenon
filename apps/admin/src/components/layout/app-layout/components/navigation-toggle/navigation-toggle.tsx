import { RiMenuLine, RiSideBarLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { useSidebar } from "#/components/ui/sidebar.tsx";

// The header's sidebar toggle, or the drawer button on phones: the only header part that reads the
// sidebar's state, so a toggle re-renders this button and not the header around it.
export function NavigationToggle() {
  const { t } = useTranslation(["common"]);
  const { isMobile, open, openMobile, toggleSidebar } = useSidebar();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={t(isMobile ? "navigation.openMenu" : "navigation.toggleSidebar")}
      aria-expanded={isMobile ? openMobile : open}
      aria-keyshortcuts="Meta+B Control+B"
      data-nav-toggle=""
      className="size-9 pointer-coarse:size-11"
      onClick={toggleSidebar}
    >
      {isMobile ? (
        <RiMenuLine aria-hidden="true" className="size-4.5" />
      ) : (
        <RiSideBarLine aria-hidden="true" className="size-4.5" />
      )}
    </Button>
  );
}
