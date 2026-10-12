// @vitest-environment jsdom
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Tabs } from "@base-ui/react/tabs";
import { domMax, LazyMotion, MotionConfigContext } from "motion/react";
import { act, createRef, useContext, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { SegmentItem } from "./components/segment-item/segment-item.tsx";
import { Segment } from "./segment.tsx";

let root: ReturnType<typeof createRoot> | undefined;
const radioRef = createRef<HTMLElement>();
const groupRef = createRef<HTMLDivElement>();
const tabRef = createRef<HTMLElement>();
const listRef = createRef<HTMLDivElement>();
const changeRadio = vi.fn<(value: unknown) => void>();
const configRead = vi.fn<(value: unknown) => void>();
let media: EventTarget & { matches: boolean };
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  changeRadio.mockClear();
  configRead.mockClear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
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
async function render(readOnly = false) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () => root?.render(<Harness readOnly={readOnly} />));
}
function button(name: string) {
  const result = Array.from(document.querySelectorAll("button")).find(
    (node) => node.textContent === name,
  );
  if (!result) {
    throw new Error(`Expected ${name}`);
  }
  return result;
}
it("composes native controlled Radio and Tabs keyboard/ref semantics with independent selected indicators", async () => {
  await render();
  const radioA = button("Radio a");
  const tabA = button("Tab a");
  const draft = document.querySelector('input[aria-label="Draft"]');
  expect(radioRef.current).toBe(radioA);
  expect(tabRef.current).toBe(tabA);
  expect(groupRef.current?.getAttribute("role")).toBe("radiogroup");
  expect(listRef.current?.getAttribute("role")).toBe("tablist");
  expect(document.querySelectorAll(".segment-indicator")).toHaveLength(2);
  await act(async () => {
    radioA.focus();
    radioA.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  await vi.waitFor(() => expect(button("Radio b").getAttribute("aria-checked")).toBe("true"));
  expect(changeRadio).toHaveBeenCalledExactlyOnceWith("b");
  expect(button("Radio b").querySelector(".segment-indicator")).not.toBeNull();
  expect(tabA.querySelector(".segment-indicator")).not.toBeNull();
  await act(async () => {
    tabA.focus();
    tabA.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  await vi.waitFor(() => expect(document.activeElement).toBe(button("Tab b")));
  expect(tabA.getAttribute("aria-selected")).toBe("true");
  await act(async () => {
    const selected = button("Tab b");
    selected.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    // Enter activates a native button via a browser click; jsdom does not perform that default.
    selected.click();
  });
  await vi.waitFor(() => expect(button("Tab b").getAttribute("aria-selected")).toBe("true"));
  expect(button("Tab b").querySelector(".segment-indicator")).not.toBeNull();
  expect(button("Radio b").querySelector(".segment-indicator")).not.toBeNull();
  expect(document.querySelector('input[aria-label="Draft"]')).toBe(draft);
  expect(document.querySelectorAll(".segment-indicator")).toHaveLength(2);
});
it("preserves true disabled buttons and readOnly selection without changing the native control nodes", async () => {
  await render();
  const first = button("Radio a");
  await render(true);
  await act(async () => {
    button("Radio b").click();
    button("Radio c").click();
  });
  expect(changeRadio).not.toHaveBeenCalled();
  expect(first.getAttribute("aria-checked")).toBe("true");
  expect(button("Radio a")).toBe(first);
  expect(button("Radio c").disabled).toBe(true);
  expect(button("Tab c").getAttribute("aria-disabled")).toBe("true");
  await act(async () => button("Tab c").click());
  expect(button("Tab a").getAttribute("aria-selected")).toBe("true");
});
it("updates both instances to zero-duration layout motion when the actual device media preference changes", async () => {
  await render();
  expect(configRead.mock.lastCall?.[0]).toMatchObject({
    reducedMotion: "never",
    transition: { duration: 0.18 },
  });
  await act(async () => {
    media.matches = true;
    media.dispatchEvent(new Event("change"));
  });
  for (const call of configRead.mock.calls.slice(-2)) {
    expect(call[0]).toMatchObject({ reducedMotion: "always", transition: { duration: 0 } });
  }
  await act(async () => button("Radio b").click());
  expect(button("Radio b").getAttribute("aria-checked")).toBe("true");
  expect(button("Radio b").querySelector(".segment-indicator")).not.toBeNull();
  expect(button("Tab a").querySelector(".segment-indicator")).not.toBeNull();
});
