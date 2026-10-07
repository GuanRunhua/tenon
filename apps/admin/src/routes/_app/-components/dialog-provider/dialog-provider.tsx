import NiceModal from "@ebay/nice-modal-react";
import { useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

type DialogProviderProps = { children: ReactNode };

// A new page retires every dialog; list search changes preserve the current draft.
export function DialogProvider({ children }: DialogProviderProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return <NiceModal.Provider key={pathname}>{children}</NiceModal.Provider>;
}
