import { expect, it } from "vite-plus/test";

import { getShortReferenceLabel } from "./reference-label.util.ts";

it("shows a longer reference's last eight characters and a reference of eight or fewer whole", () => {
  expect(getShortReferenceLabel("0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b")).toBe("…2e3f4a5b");
  expect(getShortReferenceLabel("123456789")).toBe("…23456789");
  expect(getShortReferenceLabel("12345678")).toBe("12345678");
  expect(getShortReferenceLabel("r-x")).toBe("r-x");
});
