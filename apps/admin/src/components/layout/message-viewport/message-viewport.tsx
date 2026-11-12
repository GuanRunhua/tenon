import { Toast } from "@base-ui/react/toast";
import {
  RiCheckboxCircleFill,
  RiCloseCircleFill,
  RiErrorWarningFill,
  RiInformationFill,
} from "@remixicon/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { messageManager } from "#/lib/instances/message.instance.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

const ICONS: Record<string, ReactNode> = {
  success: <RiCheckboxCircleFill aria-hidden="true" className="size-4 shrink-0 text-success" />,
  info: <RiInformationFill aria-hidden="true" className="size-4 shrink-0 text-info" />,
  warning: <RiErrorWarningFill aria-hidden="true" className="size-4 shrink-0 text-warning" />,
  error: <RiCloseCircleFill aria-hidden="true" className="size-4 shrink-0 text-destructive" />,
};

function MessageList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((item) => (
    <Toast.Root
      key={item.id}
      toast={item}
      swipeDirection="up"
      data-slot="message"
      className={cn(
        "pointer-events-auto flex max-w-full items-center gap-2 rounded-2xl border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        // Swipe follows the pointer; enter and exit slide from above.
        "transform-[translateY(var(--toast-swipe-movement-y))] transition-[opacity,translate] duration-200 motion-reduce:transition-none",
        "data-ending-style:-translate-y-2 data-ending-style:opacity-0 data-limited:hidden data-starting-style:-translate-y-2 data-starting-style:opacity-0",
      )}
    >
      {item.type && ICONS[item.type]}
      <Toast.Description />
    </Toast.Root>
  ));
}

// Top-centre and over the header like antd's message, so it needs no layout geometry and also
// serves guest pages.
export function MessageViewport() {
  const { t } = useTranslation(["common"]);
  return (
    <Toast.Provider toastManager={messageManager} timeout={4000}>
      <Toast.Portal>
        <Toast.Viewport
          aria-label={t("toast.messages")}
          className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-4 outline-none"
        >
          <MessageList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
