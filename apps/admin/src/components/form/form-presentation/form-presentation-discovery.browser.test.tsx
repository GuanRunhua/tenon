import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import {
  applyAccountPreferences,
  firstField,
  mountPresentation,
  nameInput,
  openTooltip,
  setFrameWidth,
} from "#test/form-presentation.tsx";

import { FormPresentation } from "./form-presentation.tsx";

afterEach(() => {
  applyAccountAppearance(null);
});

// A 48px label column cuts "Long name" off with an ellipsis.
const TRUNCATED = { labelWrap: "ellipsis", labelWidth: 48 } as const;

function labelTrigger() {
  const trigger = firstField().querySelector<HTMLElement>('[data-slot="tooltip-trigger"]');
  if (!trigger) {
    throw new Error("Label tooltip trigger missing");
  }
  return page.elementLocator(trigger);
}

function frames(count: number) {
  return Array.from({ length: count }).reduce<Promise<unknown>>(
    (previous) => previous.then(() => new Promise(requestAnimationFrame)),
    Promise.resolve(),
  );
}

it("discovers an ellipsized full label on input focus and hover, and suppresses the popup during stacking", async () => {
  await mountPresentation(TRUNCATED);
  const input = nameInput();
  await userEvent.click(input);
  await expect.poll(() => openTooltip()?.textContent).toBe("Long name");
  expect(firstField().querySelector("label [data-form-label-name]")?.textContent).toBe("Long name");
  input.blur();
  await expect.poll(openTooltip).toBeNull();
  await userEvent.hover(labelTrigger());
  await expect.poll(() => openTooltip()?.textContent).toBe("Long name");
  setFrameWidth(220);
  await expect.poll(() => document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
  expect(firstField().dataset.formEffectiveLayout).toBe("stacked");
  // A stacked label wraps instead of cutting off.
  expect(firstField().dataset.formEffectiveWrap).toBe("wrap");
});

// A root size change also resizes the field; this checks the resulting full-label discovery.
it("rediscovers a label cut off by an ambient fontSize change", async () => {
  const field = (labelWidth: number) => (
    <FormPresentation profile={{ labelWrap: "ellipsis", labelWidth }}>
      <FormField label="Summary" required={false}>
        <Input />
      </FormField>
    </FormPresentation>
  );
  const { rerender } = await mountPresentation({}, field(300));
  // Give the label column just the room its content (name, mark and colon) needs now.
  const label = firstField().querySelector("label");
  const name = label?.querySelector<HTMLElement>("[data-form-label-name]");
  if (!label || !name) {
    throw new Error("Label name missing");
  }
  const range = document.createRange();
  range.selectNodeContents(label);
  const styles = getComputedStyle(label);
  const content =
    range.getBoundingClientRect().width +
    Number.parseFloat(styles.paddingLeft) +
    Number.parseFloat(styles.paddingRight);
  await rerender({}, field(Math.ceil(content)));
  // Not cut off: the name's full width fits its column.
  await expect
    .poll(() => label.getBoundingClientRect().width < 300 && name.scrollWidth <= name.clientWidth)
    .toBe(true);
  const input = page.getByRole("textbox", { name: "Summary" }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Summary input missing");
  }
  input.focus();
  await frames(3);
  expect(openTooltip()).toBeNull();
  applyAccountPreferences({
    tokens: {
      ...DEFAULT_APPEARANCE.tokens,
      typography: { ...DEFAULT_APPEARANCE.tokens.typography, rootFontSizePx: 20 },
    },
  });
  await expect.poll(() => openTooltip()?.textContent).toBe("Summary");
  expect(page.getByRole("textbox", { name: "Summary" }).element()).toBe(input);
  expect(document.activeElement).toBe(input);
});

it("dismisses full-name discovery with Escape while retaining the dirty focused input, then rediscovers on new focus", async () => {
  await mountPresentation(TRUNCATED);
  const input = nameInput();
  await userEvent.click(input);
  await userEvent.keyboard("Draft");
  await expect.poll(openTooltip).not.toBeNull();
  await userEvent.keyboard("{Escape}");
  await expect.poll(openTooltip).toBeNull();
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("Draft");
  expect(nameInput()).toBe(input);
  input.blur();
  input.focus();
  await expect.poll(openTooltip).not.toBeNull();
});

it("retains hover discovery while moving from the label into its popup and can rediscover after dismissal", async () => {
  await mountPresentation(TRUNCATED);
  await userEvent.hover(labelTrigger());
  await expect.poll(openTooltip).not.toBeNull();
  const popup = openTooltip();
  if (!popup) {
    throw new Error("Tooltip popup missing");
  }
  await userEvent.hover(page.elementLocator(popup));
  await frames(3);
  expect(openTooltip()).toBe(popup);
  expect(popup.getAttribute("tabindex")).not.toBe("0");
  await userEvent.keyboard("{Escape}");
  await expect.poll(openTooltip).toBeNull();
  await userEvent.hover(page.getByRole("button", { name: "Save" }));
  await userEvent.hover(labelTrigger());
  await expect.poll(openTooltip).not.toBeNull();
});

it("leaves nested Select portal focus and Escape with the original popup owner", async () => {
  await mountPresentation(
    {},
    <FormPresentation profile={TRUNCATED}>
      <FormField label="Long name" required>
        <Select
          defaultValue="one"
          items={[
            { value: "one", label: "First" },
            { value: "two", label: "Second" },
          ]}
        >
          <SelectTrigger aria-label="Long name">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="one">First</SelectItem>
            <SelectItem value="two">Second</SelectItem>
          </SelectContent>
        </Select>
      </FormField>
    </FormPresentation>,
  );
  const trigger = page.getByRole("combobox", { name: "Long name" });
  const triggerElement = trigger.element();
  const field = firstField();
  if (!(triggerElement instanceof HTMLElement)) {
    throw new Error("Select trigger missing");
  }
  triggerElement.focus();
  await expect.poll(openTooltip).not.toBeNull();
  await userEvent.click(trigger);
  await expect.element(page.getByRole("listbox")).toBeVisible();
  // The Select moves focus into its own portal, outside the field.
  await expect.poll(() => field.contains(document.activeElement)).toBe(false);
  await expect.poll(openTooltip).toBeNull();
  await userEvent.keyboard("{Escape}");
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(trigger).toMatchTextContent("First");
  expect(trigger.element()).toBe(triggerElement);
});
