import { RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";

type TabScrollButtonProps = { direction: -1 | 1; isDisabled: boolean; onPress: () => void };

// Arrows retain their space while disabled, keeping the scroll viewport stable at either limit.
// A disabled arrow stays focusable, so keyboard focus never drops to the page at a limit.
export function TabScrollButton({ direction, isDisabled, onPress }: TabScrollButtonProps) {
  const { t } = useTranslation(["common"]);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="page-tab-arrow"
      aria-label={t(direction < 0 ? "tabs.scrollLeft" : "tabs.scrollRight")}
      disabled={isDisabled}
      focusableWhenDisabled
      onClick={onPress}
    >
      {direction < 0 ? (
        <RiArrowLeftSLine aria-hidden="true" />
      ) : (
        <RiArrowRightSLine aria-hidden="true" />
      )}
    </Button>
  );
}
