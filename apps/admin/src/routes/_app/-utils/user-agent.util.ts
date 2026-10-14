import { differenceInCalendarDays } from "date-fns";

// Specific Chromium variants precede Chrome; raw or unknown UA text is never shown to the user.
export function describeUserAgent(userAgent: string | null) {
  if (!userAgent) {
    return undefined;
  }
  const browsers = [
    [/Edg(?:e|A|iOS)?\//, "Edge"],
    [/(?:OPR|Opera)\//, "Opera"],
    [/(?:Firefox|FxiOS)\//, "Firefox"],
    [/(?:Chrome|CriOS)\//, "Chrome"],
    [/Version\/.*Safari\//, "Safari"],
  ] as const;
  const platforms = [
    [/Android/, "Android"],
    [/iPhone|iPad|iPod/, "iOS"],
    [/Windows/, "Windows"],
    [/Macintosh|Mac OS X/, "macOS"],
    [/CrOS/, "ChromeOS"],
    [/Linux/, "Linux"],
  ] as const;
  const browser = browsers.find(([pattern]) => pattern.test(userAgent))?.[1];
  const platform = platforms.find(([pattern]) => pattern.test(userAgent))?.[1];
  return browser && platform ? `${browser} · ${platform}` : undefined;
}

// Calendar days use the viewer's local zone, including DST; future skew stays in today's bucket.
export function getActivityDay(lastActiveAt: Date) {
  return Math.max(0, differenceInCalendarDays(new Date(), lastActiveAt));
}
