import { Toast } from "@base-ui/react/toast";
import type { ReactNode } from "react";

// Short auto-closing confirmations, like antd's message. Notifications that need a title, an
// action or no timeout use the shared base-nova toast instead.
export const messageManager = Toast.createToastManager();

function show(type: "success" | "info" | "warning" | "error") {
  return (description: ReactNode) => messageManager.add({ type, description });
}

export const message = {
  success: show("success"),
  info: show("info"),
  warning: show("warning"),
  error: show("error"),
};
