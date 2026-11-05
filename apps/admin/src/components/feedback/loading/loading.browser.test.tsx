import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { Loading } from "./loading.tsx";

function visibility(label: string) {
  return getComputedStyle(page.getByText(label).element().closest("[style]") ?? document.body)
    .visibility;
}

// The browser project runs under reduced motion, which the reveal must not shorten: it is a wait.
// A one-second delay keeps the first read inside the wait even on a loaded machine.
it("stays hidden for its delay, then shows, while a zero delay shows at once", async () => {
  await render(
    <I18nextProvider i18n={createI18n()}>
      <Loading label="Delayed" delay={1000} />
      <Loading
        label="Skeleton rows"
        delay={1000}
        indicator={<span className="block h-4" />}
        className="flex flex-col"
      />
      <Loading label="At once" delay={0} />
    </I18nextProvider>,
  );
  expect(visibility("Delayed")).toBe("hidden");
  expect(visibility("Skeleton rows")).toBe("hidden");
  expect(visibility("At once")).toBe("visible");
  await expect.poll(() => visibility("Delayed"), { timeout: 3000 }).toBe("visible");
  expect(visibility("Skeleton rows")).toBe("visible");
});
