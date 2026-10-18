import { useEffect } from "react";

import { toast } from "#/components/ui/toast.tsx";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { APPEARANCE_ERROR_TIMEOUT } from "#/lib/constants/appearance.constants.ts";

import { AppearanceFeedbackMessage } from "./appearance-feedback-message.tsx";
import { ReloadLabel } from "./reload-label.tsx";

// Only appearance actions create these toasts; persistent recovery also remains beside the switch.
export function AppearanceFeedback() {
  const failure = usePreferences((state) => state.failure);
  useEffect(() => {
    if (!failure) {
      return;
    }
    const id = toast.add({
      type: "error",
      description: <AppearanceFeedbackMessage failure={failure} />,
      timeout: failure.kind === "rejected" ? APPEARANCE_ERROR_TIMEOUT : 0,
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
