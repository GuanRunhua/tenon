import { useEffect } from "react";

import { toast } from "#/components/ui/toast.tsx";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { TOAST_LONG_TIMEOUT } from "#/lib/constants/toast.constants.ts";

import { AppearanceFeedbackMessage } from "./appearance-feedback-message.tsx";
import { ReloadLabel } from "./reload-label.tsx";

// Only appearance actions create these toasts; persistent recovery also remains beside the switch.
// Rejected saves leave time to read their reference; required recovery has no timeout.
export function AppearanceFeedback() {
  const failure = usePreferences((state) => state.failure);
  useEffect(() => {
    if (!failure) {
      return;
    }
    const id = toast.add({
      type: "error",
      description: <AppearanceFeedbackMessage failure={failure} />,
      timeout: failure.kind === "rejected" ? TOAST_LONG_TIMEOUT : 0,
      actionProps:
        failure.kind === "rejected"
          ? undefined
          : {
              children: <ReloadLabel />,
              onClick: () => window.location.reload(),
            },
    });
    return () => toast.close(id);
  }, [failure]);
  return null;
}
