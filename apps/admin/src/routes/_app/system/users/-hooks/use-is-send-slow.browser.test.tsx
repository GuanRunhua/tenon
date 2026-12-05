import { afterEach, expect, it, vi } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { useIsSendSlow } from "./use-is-send-slow.ts";

afterEach(() => {
  vi.useRealTimers();
});

function Send({ isPending }: { isPending: boolean }) {
  return <output>{useIsSendSlow(isPending) ? "slow" : "waiting"}</output>;
}

it("turns slow once a send has been pending for 9 seconds, and back as soon as it ends", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const screen = await render(<Send isPending />);
  const output = screen.getByRole("status");
  await vi.advanceTimersByTimeAsync(8_999);
  // A render inside act commits any update the clock has released so far.
  await screen.rerender(<Send isPending />);
  expect(output.element().textContent).toBe("waiting");
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  await expect.element(output).toHaveTextContent("slow");
  await screen.rerender(<Send isPending={false} />);
  expect(output.element().textContent).toBe("waiting");
  // A retry waits its own 9 seconds rather than inheriting the earlier send's.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await screen.rerender(<Send isPending />);
  await vi.advanceTimersByTimeAsync(8_999);
  await screen.rerender(<Send isPending />);
  expect(output.element().textContent).toBe("waiting");
});
