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
