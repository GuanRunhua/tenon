import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { Checkbox } from "./checkbox.tsx";

// Base UI renders the root as a span, which `:disabled` never matches.
it("dims a disabled checkbox outside a field", async () => {
  await render(
    <>
      <Checkbox aria-label="Enabled" defaultChecked />
      <Checkbox aria-label="Disabled" defaultChecked disabled />
    </>,
  );
  const opacity = (name: string) =>
    getComputedStyle(page.getByRole("checkbox", { name }).element()).opacity;
  expect(opacity("Enabled")).toBe("1");
  expect(opacity("Disabled")).toBe("0.5");
});
