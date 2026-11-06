import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Tabs } from "@base-ui/react/tabs";
import { domMax, LazyMotion, MotionConfigContext } from "motion/react";
import { createRef, useContext, useState } from "react";
import type { ContextType } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { SegmentItem } from "./components/segment-item/segment-item.tsx";
import { Segment } from "./segment.tsx";

const radioRef = createRef<HTMLElement>();
const groupRef = createRef<HTMLDivElement>();
const tabRef = createRef<HTMLElement>();
const listRef = createRef<HTMLDivElement>();
const changeRadio = vi.fn<(value: unknown) => void>();
const configRead = vi.fn<(value: ContextType<typeof MotionConfigContext>) => void>();

// Each test starts on a device that allows motion; the project default is reduced motion.
beforeEach(async () => {
  changeRadio.mockClear();
  configRead.mockClear();
  await setReducedMotion("no-preference");
});
afterEach(async () => {
  await setReducedMotion("reduce");
});

// Replaces every emulated media feature, so the colour scheme keeps Playwright's default.
async function setReducedMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
}

function ReadMotionConfig() {
  configRead(useContext(MotionConfigContext));
  return null;
}
function Harness({ readOnly = false }: { readOnly?: boolean }) {
  const [radio, setRadio] = useState("a");
  const [tab, setTab] = useState("a");
  return (
    <LazyMotion features={domMax} strict>
      <RadioGroup
        ref={groupRef}
        render={<Segment />}
        aria-label="Mode"
        value={radio}
        readOnly={readOnly}
        onValueChange={(value) => {
          changeRadio(value);
          if (typeof value === "string") {
            setRadio(value);
          }
        }}
      >
        {["a", "b", "c"].map((value) => (
          <Radio.Root
            key={value}
            value={value}
            nativeButton
            disabled={value === "c"}
            ref={value === "a" ? radioRef : undefined}
            render={(props, state) => <SegmentItem {...props} selected={state.checked} />}
          >
            Radio {value}
          </Radio.Root>
        ))}
        <ReadMotionConfig />
      </RadioGroup>
      <Tabs.Root
        value={tab}
        onValueChange={(value) => {
          if (typeof value === "string") {
            setTab(value);
          }
        }}
      >
        <Tabs.List ref={listRef} render={<Segment />} aria-label="Groups">
          {["a", "b", "c"].map((value) => (
            <Tabs.Tab
              key={value}
              value={value}
              disabled={value === "c"}
              ref={value === "a" ? tabRef : undefined}
              render={(props, state) => <SegmentItem {...props} selected={state.active} />}
            >
              Tab {value}
            </Tabs.Tab>
          ))}
          <ReadMotionConfig />
        </Tabs.List>
        <Tabs.Panel value="a" keepMounted>
          <input aria-label="Draft" defaultValue="kept" />
        </Tabs.Panel>
        <Tabs.Panel value="b" keepMounted>
          Second panel
        </Tabs.Panel>
      </Tabs.Root>
    </LazyMotion>
  );
}

it("composes native controlled Radio and Tabs keyboard/ref semantics", async () => {
  const screen = await render(<Harness />);
  const radioA = screen.getByRole("radio", { name: "Radio a" });
  const radioB = screen.getByRole("radio", { name: "Radio b" });
  const tabA = screen.getByRole("tab", { name: "Tab a" });
  const tabB = screen.getByRole("tab", { name: "Tab b" });
  const draft = screen.getByRole("textbox", { name: "Draft", includeHidden: true }).element();
  expect(radioRef.current).toBe(radioA.element());
  expect(tabRef.current).toBe(tabA.element());
  expect(groupRef.current?.getAttribute("role")).toBe("radiogroup");
  expect(listRef.current?.getAttribute("role")).toBe("tablist");
  expect(radioA.element().tagName).toBe("BUTTON");
  expect(tabA.element().tagName).toBe("BUTTON");

  await userEvent.click(radioA);
  changeRadio.mockClear();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(radioB).toHaveAttribute("aria-checked", "true");
  expect(changeRadio).toHaveBeenCalledExactlyOnceWith("b");

  await userEvent.click(tabA);
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(() => document.activeElement).toBe(tabB.element());
  await expect.element(tabA).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{Enter}");
  await expect.element(tabB).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("textbox", { name: "Draft", includeHidden: true }).element()).toBe(draft);
});

it("preserves true disabled buttons and readOnly selection without changing the native control nodes", async () => {
  const screen = await render(<Harness />);
  const first = screen.getByRole("radio", { name: "Radio a" }).element();
  await screen.rerender(<Harness readOnly />);
  await expect
    .element(screen.getByRole("radiogroup", { name: "Mode" }))
    .toHaveAttribute("aria-readonly", "true");
  await userEvent.click(screen.getByRole("radio", { name: "Radio b" }));
  // A disabled control is not actionable, so the press skips Playwright's enabled check.
  await userEvent.click(screen.getByRole("radio", { name: "Radio c" }), { force: true });
  expect(changeRadio).not.toHaveBeenCalled();
  expect(first.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("radio", { name: "Radio a" }).element()).toBe(first);
  await expect.element(screen.getByRole("radio", { name: "Radio c" })).toBeDisabled();
  const tabC = screen.getByRole("tab", { name: "Tab c" });
  await expect.element(tabC).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(tabC, { force: true });
  await expect
    .element(screen.getByRole("tab", { name: "Tab a" }))
    .toHaveAttribute("aria-selected", "true");
  await expect.element(tabC).toHaveAttribute("aria-selected", "false");
});

it("updates both instances to zero-duration layout motion when the actual device media preference changes", async () => {
  const screen = await render(<Harness />);
  expect(configRead.mock.lastCall?.[0]).toMatchObject({
    reducedMotion: "never",
    transition: { duration: 0.18 },
  });
  configRead.mockClear();
  await setReducedMotion("reduce");
  // Both instances read the new configuration after the device preference changes.
  await expect
    .poll(() =>
      configRead.mock.calls
        .slice(-2)
        .map(([config]) => [config.reducedMotion, config.transition?.duration]),
    )
    .toStrictEqual([
      ["always", 0],
      ["always", 0],
    ]);
  await userEvent.click(screen.getByRole("radio", { name: "Radio b" }));
  await expect
    .element(screen.getByRole("radio", { name: "Radio b" }))
    .toHaveAttribute("aria-checked", "true");
});
