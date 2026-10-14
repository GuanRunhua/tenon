import { afterEach, expect, it, vi } from "vite-plus/test";

import { startPageLoad } from "./page-load.util.ts";

afterEach(() => vi.unstubAllGlobals());

// Node has no document; the stub records which navigation the helper requests.
function stubLocation(href: string) {
  const location = { href, assign: vi.fn<(href: string) => void>(), reload: vi.fn<() => void>() };
  vi.stubGlobal("window", { location });
  return location;
}

it("loads another address, or the current one without a fragment, as a new page", () => {
  const cases = [
    ["http://localhost/account#profile", "/sign-in?reason=expired&redirect=%2Faccount%23profile"],
    ["http://localhost/users?page=2", "/users?page=2"],
    ["http://localhost/users#details", "/users"],
  ] as const;
  expect(cases).toHaveLength(3);
  for (const [current, href] of cases) {
    const location = stubLocation(current);
    startPageLoad(href);
    expect(location.assign).toHaveBeenCalledExactlyOnceWith(href);
    expect(location.reload).not.toHaveBeenCalled();
  }
});

it("reloads the current address with a fragment, which assigning would only scroll to", () => {
  const location = stubLocation("http://localhost/users?page=2#details");
  startPageLoad("/users?page=2#details");
  expect(location.reload).toHaveBeenCalledOnce();
  expect(location.assign).not.toHaveBeenCalled();
});
