import { useEffect, useState } from "react";

function localMinute() {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
// Generated presentation never enters preferences; foreground resumes at the current local minute.
export function useMinuteTime(isActive: boolean) {
  const [time, setTime] = useState(localMinute);
  useEffect(() => {
    if (!isActive) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refresh() {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") {
        return;
      }
      setTime(localMinute());
      timer = setTimeout(refresh, 60_000 - (Date.now() % 60_000));
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [isActive]);
  return time;
}
