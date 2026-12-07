import { expect, it } from "vite-plus/test";

import { groupInFours } from "./group-in-fours.util.ts";

it("groups by four graphemes without splitting an emoji or a flag", () => {
  expect(groupInFours("Q7mz4KpR2xWb9TcN")).toBe("Q7mz 4KpR 2xWb 9TcN");
  expect(groupInFours("ab👩‍💻🇦🇺cd")).toBe("ab👩‍💻🇦🇺 cd");
  expect(groupInFours("")).toBe("");
});
