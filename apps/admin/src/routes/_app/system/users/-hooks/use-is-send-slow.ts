import { useEffect, useState } from "react";

// The API retries an in-request email send for up to 25 seconds; past this, the wait is the
// provider's, not a normal round trip.
const SLOW_SEND_DELAY_MS = 9_000;

// Tells a dialog that an email send has been pending long enough to say the service is slow; a new
// send starts its own delay.
export function useIsSendSlow(isPending: boolean): boolean {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (!isPending) {
      return;
    }
    const timer = setTimeout(() => setIsSlow(true), SLOW_SEND_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setIsSlow(false);
    };
  }, [isPending]);
  return isSlow;
}
