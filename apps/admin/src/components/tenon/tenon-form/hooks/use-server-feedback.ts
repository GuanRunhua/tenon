import { useEffect } from "react";

import { getServerFeedback } from "../utils/server-feedback.util.ts";
import type { ServerFeedbackForm } from "../utils/server-feedback.util.ts";

// The semantic owner shares its native store's feedback source with every reader and keeps edit
// observation attached while mounted; its unmount retires late continuations.
export function useServerFeedback(form: ServerFeedbackForm) {
  const feedback = getServerFeedback(form);
  useEffect(() => feedback.attach(), [feedback]);
  return feedback;
}
