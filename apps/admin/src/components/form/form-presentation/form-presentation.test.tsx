import { readFileSync } from "node:fs";

import { Field } from "@base-ui/react/field";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

// @vitest-environment jsdom
import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { PasswordInput } from "#/components/form/password-input/password-input.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";

import { FormPresentation } from "./form-presentation.tsx";

let root: ReturnType<typeof createRoot> | undefined;
let width = 600;
let isCoarse = false;
const resize = new Set<() => void>();
const mediaListeners = new Set<() => void>();
afterEach(async () => {
  await act(async () => root?.unmount());
  applyAccountAppearance(null);
  document.body.replaceChildren();
  document.head.querySelectorAll("[data-form-test-style]").forEach((style) => style.remove());
  resize.clear();
  mediaListeners.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Seed the real appearance store; presentation has no separate preference injection surface.
async function mount(
  profile: Parameters<typeof FormPresentation>[0]["profile"] = {},
  content?: ReactNode,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  width = 600;
  isCoarse = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === "(pointer: coarse)" && isCoarse;
    },
    addEventListener: (_event: string, listener: () => void) => mediaListeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => mediaListeners.delete(listener),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class implements ResizeObserver {
      private listener: () => void;
      private targets = new Set<Element>();
      observe(target: Element) {
        this.targets.add(target);
        resize.add(this.listener);
      }
      unobserve(target: Element) {
        this.targets.delete(target);
      }
      disconnect() {
        resize.delete(this.listener);
      }
      constructor(callback: ResizeObserverCallback) {
        this.listener = () =>
          callback(
            [...this.targets].map((target) => ({
              target,
              contentRect: target.getBoundingClientRect(),
              borderBoxSize: [{ inlineSize: width, blockSize: 40 }],
              contentBoxSize: [{ inlineSize: width, blockSize: 40 }],
              devicePixelContentBoxSize: [{ inlineSize: width, blockSize: 40 }],
            })),
            this,
          );
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (!this.hasAttribute("data-form-label-name")) {
      return 0;
    }
    const naturalWidth = (this.textContent?.length ?? 0) * 7;
    return this.style.width === "max-content" ? naturalWidth : Math.max(naturalWidth, width);
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? width : 0;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    let measuredWidth = width;
    if (this.hasAttribute("data-form-mark")) {
      measuredWidth = (this.textContent?.length ?? 0) * 6 + (this.dataset.tag === "true" ? 10 : 0);
    } else if (this.hasAttribute("data-form-colon-mark")) {
      measuredWidth = 4;
    }
    return {
      width: measuredWidth,
      height: 40,
      x: 0,
      y: 0,
      top: 0,
      right: width,
      bottom: 40,
      left: 0,
      toJSON: () => ({}),
    };
  });
  const stylesheet = document.createElement("style");
  stylesheet.dataset.formTestStyle = "";
  stylesheet.textContent =
    ".tenon-form-field { font-size: 14px; column-gap: 12px } .tenon-form-label { column-gap: 4px }";
  document.head.append(stylesheet);
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  function Draft() {
    const form = useForm({
      defaultValues: { name: "", boolean: false, choices: Array<string>() },
      validationLogic: revalidateLogic(),
      validators: {
        onDynamic: z.object({
          name: z.string().min(1),
          boolean: z.boolean(),
          choices: z.array(z.string()),
        }),
      },
    });
    return (
      <FormPresentation profile={profile}>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Field name="name">
            {(field) => (
              <FormField label="Long name" required invalid={field.state.meta.errors.length > 0}>
                <Input
                  required
                  size={24}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
                {field.state.meta.errors.length > 0 && <Field.Error match>Name needed</Field.Error>}
              </FormField>
            )}
          </form.Field>
          <FormField label="中文名称" required={false}>
            <Input />
          </FormField>
          <FormField label="Boolean" required={false}>
            <Input type="checkbox" />
          </FormField>
          <FormField label="Choices" required={false}>
            <Input />
          </FormField>
          <form.Subscribe selector={(state) => state.values.name}>
            {(name) => <output data-layout-model="">{JSON.stringify({ name })}</output>}
          </form.Subscribe>
          <button type="submit">Save</button>
        </form>
      </FormPresentation>
    );
  }
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <PreferenceConfigProvider>{content ?? <Draft />}</PreferenceConfigProvider>
      </I18nextProvider>,
    ),
  );
}

// The same geometry observer also drives the independent native-bound presentation family.
function NativeDraft() {
  const form = useForm({ defaultValues: { name: "Draft" } });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} layout="horizontal" labelWidth={112}>
      <TenonFormInput name="name" label="Name" />
      <form.Subscribe selector={(state) => state.values}>
        {(values) => <output data-layout-model="">{JSON.stringify(values)}</output>}
      </form.Subscribe>
    </TenonForm>
  );
}

it("resolves each property from explicit declaration, sparse account intent and project defaults", async () => {
  await mount({ layout: "vertical", labelWidth: 317, size: undefined, hasColon: false });
  await act(async () =>
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      preferences: {
        ...DEFAULT_APPEARANCE,
        form: {
          layout: "inline",
          size: "large",
          variant: "filled",
          hasColon: true,
          labelAlign: "right",
        },
      },
    }),
  );
  const field = document.querySelector<HTMLElement>("[data-form-field]");
  expect(field?.dataset.formLayout).toBe("vertical");
  expect(field?.dataset.formSize).toBe("large");
  expect(field?.dataset.formVariant).toBe("filled");
  expect(field?.dataset.formLabelAlign).toBe("right");
  expect(field?.dataset.formColon).toBe("false");
  expect(field?.style.getPropertyValue("--form-label-width")).toBe("317px");
  await act(async () => applyAccountAppearance(null));
  expect(field?.dataset.formSize).toBe("medium");
  expect(field?.dataset.formVariant).toBe("outlined");
  expect(field?.dataset.formLabelAlign).toBe("left");
});

it("keeps the input, dirty value, validation feedback and focus through narrow container reflow and account changes", async () => {
  await mount();
  const input = document.querySelector<HTMLInputElement>("input");
  const field = input?.closest<HTMLElement>("[data-form-field]");
  await act(async () => document.querySelector<HTMLButtonElement>("button")?.click());
  expect(document.body.textContent).toContain("Name needed");
  await act(async () => input?.focus());
  await act(async () => {
    width = 220;
    resize.forEach((listener) => listener());
  });
  expect(field?.dataset.formEffectiveLayout).toBe("stacked");
  expect(field?.dataset.formEffectiveColon).toBe("false");
  expect(document.querySelector("input")).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(document.body.textContent).toContain("Name needed");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "Draft");
    input?.dispatchEvent(new Event("input", { bubbles: true }));
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      preferences: {
        ...DEFAULT_APPEARANCE,
        form: { requiredMark: "tag", labelWrap: "ellipsis", hasColon: false },
      },
    });
  });
  expect(input?.value).toBe("Draft");
  expect(input?.size).toBe(24);
  await act(async () => {
    width = 700;
    resize.forEach((listener) => listener());
  });
  expect(field?.dataset.formEffectiveLayout).toBe("horizontal");
  expect(field?.dataset.formEffectiveWrap).toBe("ellipsis");
  await act(async () => {
    isCoarse = true;
    mediaListeners.forEach((listener) => listener());
  });
  expect(field?.dataset.formEffectiveWrap).toBe("wrap");
  await act(async () => {
    isCoarse = false;
    mediaListeners.forEach((listener) => listener());
  });
  expect(field?.dataset.formEffectiveWrap).toBe("ellipsis");
  expect(document.body.textContent).not.toContain("Name needed");
});

it("preserves explicit default and personal false intents, then drops personal choices for pending accounts", async () => {
  await mount({ size: "medium", hasColon: undefined });
  await act(async () =>
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      preferences: { ...DEFAULT_APPEARANCE, form: { size: "large", hasColon: false } },
    }),
  );
  const field = document.querySelector<HTMLElement>("[data-form-field]");
  expect(field?.dataset.formSize).toBe("medium");
  expect(field?.dataset.formColon).toBe("false");
  await act(async () =>
    applyAccountAppearance({
      id: "pending",
      isPasswordSetupRequired: true,
      preferences: { ...DEFAULT_APPEARANCE, form: { size: "large", hasColon: false } },
    }),
  );
  expect(field?.dataset.formSize).toBe("medium");
  expect(field?.dataset.formColon).toBe("true");
});

it("discovers an ellipsized full label on input focus and hover, and suppresses the popup during stacking", async () => {
  await mount({ labelWrap: "ellipsis" });
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 200 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 112 : 0;
  });
  await act(async () => resize.forEach((listener) => listener()));
  const input = document.querySelector<HTMLInputElement>("input");
  await act(async () => input?.focus());
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe("Long name"),
  );
  expect(
    document.querySelector("label")?.querySelector("[data-form-label-name]")?.textContent,
  ).toBe("Long name");
  await act(async () => input?.blur());
  await act(async () =>
    document
      .querySelector('[data-slot="tooltip-trigger"]')
      ?.dispatchEvent(new MouseEvent("mouseenter")),
  );
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')?.textContent).toBe(
      "Long name",
    ),
  );
  await act(async () => {
    width = 220;
    resize.forEach((listener) => listener());
  });
  expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
});

it("labels a compound choice group without replacing each member's own name", async () => {
  await mount();
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <PreferenceConfigProvider>
          <FormField label="Members" required isGroup>
            <Checkbox aria-label="First person" />
            <Checkbox aria-label="Second person" />
          </FormField>
        </PreferenceConfigProvider>
      </I18nextProvider>,
    ),
  );
  const group = document.querySelector('[role="group"]');
  const groupLabel = group?.getAttribute("aria-labelledby");
  expect(groupLabel).toBeTruthy();
  const choices = [...document.querySelectorAll('[role="checkbox"]')];
  expect(choices).toHaveLength(2);
  expect(choices.map((choice) => choice.getAttribute("aria-label"))).toStrictEqual([
    "First person",
    "Second person",
  ]);
  for (const choice of choices) {
    expect(choice.getAttribute("aria-labelledby")).not.toBe(groupLabel);
    expect(choice.getAttribute("aria-describedby")).not.toBe(
      group?.getAttribute("aria-describedby"),
    );
  }
});

it.each(["default", "optional", "hidden", "tag"] as const)(
  "keeps bare labels and actual requiredness in %s mark mode",
  async (requiredMark) => {
    await mount({ requiredMark });
    const labels = [...document.querySelectorAll("label")];
    expect(labels).toHaveLength(4);
    expect(
      labels.map((label) => label.querySelector("[data-form-label-name]")?.textContent),
    ).toStrictEqual(["Long name", "中文名称", "Boolean", "Choices"]);
    const marks = [...document.querySelectorAll("[data-form-mark]")].map(
      (mark) => mark.textContent,
    );
    const expectedMarks = {
      default: ["*"],
      optional: ["Optional", "Optional", "Optional"],
      tag: ["Required", "Optional", "Optional", "Optional"],
      hidden: [],
    };
    expect(marks).toStrictEqual(expectedMarks[requiredMark]);
    expect(document.querySelector<HTMLInputElement>("input")?.required).toBe(true);
  },
);

it.each(["outlined", "filled", "borderless", "underlined"] as const)(
  "retains native input size while exposing %s recipes and each control size",
  async (variant) => {
    for (const size of ["small", "medium", "large"] as const) {
      await mount({ variant, size });
      expect(document.querySelector<HTMLElement>("[data-form-field]")?.dataset.formVariant).toBe(
        variant,
      );
      expect(document.querySelector<HTMLElement>("[data-form-field]")?.dataset.formSize).toBe(size);
      expect(document.querySelector<HTMLInputElement>("input")?.getAttribute("size")).toBe("24");
      await act(async () => root?.unmount());
      root = undefined;
      document.body.replaceChildren();
    }
  },
);

// The form reaches its controls through tokens rather than an unlayered recipe, so a caller's
// height class replaces the control's token height inside a form.
it("lets a height class on an Input inside a form replace the form control height", async () => {
  await mount(
    {},
    <FormPresentation>
      <FormField label="Sized" required={false}>
        <Input className="h-10" />
      </FormField>
    </FormPresentation>,
  );
  const input = document.querySelector<HTMLInputElement>('[data-slot="input"]');
  expect(input?.closest(".tenon-form-presentation")).not.toBeNull();
  expect(input?.classList.contains("h-10")).toBe(true);
  expect(input?.classList.contains("h-(--form-control-box-height,--spacing(8))")).toBe(false);
  expect(input?.classList.contains("min-h-(--form-control-min-height,auto)")).toBe(true);
  const css = readFileSync("src/styles/forms.css", "utf8");
  const inputRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) =>
    selector?.includes('[data-slot="input"]'),
  );
  expect(inputRules.some(([, , body]) => /(^|[\s;])(min-)?height\s*:/.test(body ?? ""))).toBe(
    false,
  );
});

// The unlayered coarse-pointer floor outranks every utility, so it reads the same form tokens:
// a control, action or accessory above 44px keeps its form height on coarse pointers.
it("lets the shared coarse floor keep a form height above 44px on controls, actions and accessories", async () => {
  await mount(
    {},
    <FormPresentation profile={{ size: "large" }}>
      <FormField label="Sized" required={false}>
        <Input />
      </FormField>
      <FormField label="Secret" required={false}>
        <PasswordInput />
      </FormField>
      <SubmitButton isPending={false}>Save</SubmitButton>
    </FormPresentation>,
  );
  const coarseRules = [
    ...readFileSync("src/styles.css", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/@media\s*\(pointer:\s*coarse\)\s*\{([\s\S]*?)\n\}/g),
  ].flatMap((block) =>
    [...(block[1] ?? "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
      selectors: (selector ?? "").split(",").map((part) => part.trim()),
      body: body ?? "",
    })),
  );
  function floorFor(element: Element | null) {
    return coarseRules
      .filter((rule) => rule.selectors.some((selector) => element?.matches(selector)))
      .map((rule) => rule.body.replace(/\s+/g, " ").trim());
  }
  const input = document.querySelector('[data-slot="input"]:not([type="password"])');
  const save = document.querySelector('button[type="submit"]');
  const reveal =
    document.querySelector('input[type="password"]')?.parentElement?.querySelector("button") ??
    null;
  expect(floorFor(input)).toContain("min-height: max(44px, var(--form-control-min-height, 0px));");
  expect(floorFor(save)).toContain(
    "min-height: max(44px, var(--button-min-height, 0px)); min-width: max(44px, var(--button-min-width, 0px));",
  );
  expect(floorFor(reveal)).toContain(
    "min-height: max(44px, var(--button-min-height, 0px)); min-width: max(44px, var(--button-min-width, 0px));",
  );
  expect(save?.hasAttribute("data-form-action")).toBe(true);
  expect(save?.classList).toContain(
    "data-form-action:[--button-min-height:var(--form-control-min-height)]",
  );
  expect(reveal?.classList).toContain("[--button-min-height:var(--form-control-min-height)]");
  expect(reveal?.classList).toContain("[--button-min-width:var(--form-control-min-height)]");
  expect(readFileSync("src/styles/forms.css", "utf8")).toContain(
    "--form-control-min-height: max(var(--form-control-height), 44px);",
  );
  expect(
    input
      ?.closest<HTMLElement>(".tenon-form-presentation")
      ?.style.getPropertyValue("--form-control-height"),
  ).toBe("3rem");
});

it("counts inline marks, colon, gaps and declared control minima, then restores after stacking", async () => {
  await mount({ layout: "inline" });
  await act(async () =>
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      preferences: { ...DEFAULT_APPEARANCE, form: { requiredMark: "hidden" } },
    }),
  );
  const input = document.querySelector<HTMLInputElement>("input");
  const field = input?.closest<HTMLElement>("[data-form-field]");
  if (!input || !field) {
    throw new Error("Expected the mounted field");
  }
  input.style.minWidth = "360px";
  await act(async () => {
    width = 465;
    resize.forEach((listener) => listener());
  });
  expect(field.dataset.formEffectiveLayout).toBe("inline");
  await act(async () =>
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      preferences: { ...DEFAULT_APPEARANCE, form: { requiredMark: "tag" } },
    }),
  );
  expect(field.dataset.formEffectiveLayout).toBe("stacked");
  await act(async () => {
    width = 600;
    resize.forEach((listener) => listener());
  });
  expect(field.dataset.formEffectiveLayout).toBe("inline");
  expect(field.dataset.formEffectiveColon).toBe("true");
  expect(document.querySelector("input")).toBe(input);
});

it.each(["legacy", "native"])(
  "uses a capped absolute control minimum for %s reflow without losing value, node or focus",
  async (family) => {
    await mount(
      { layout: "horizontal", labelWidth: 112 },
      family === "native" ? <NativeDraft /> : undefined,
    );
    const input = document.querySelector<HTMLInputElement>("input");
    const field = input?.closest<HTMLElement>("[data-form-field]");
    if (!input || !field) {
      throw new Error("Missing mounted input and field");
    }
    field.style.fontSize = "16px";
    input.style.minWidth = "min(240px, 100%)";
    await act(async () => {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      if (!descriptor?.set) {
        throw new Error("Missing native value setter");
      }
      descriptor.set.call(input, "Retained draft");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    });
    const observerCount = resize.size;
    await act(async () => {
      width = 348;
      resize.forEach((listener) => listener());
    });
    // 348 fits112+12+13*16, but not the declared112+12+240 minimum.
    expect(field.dataset.formEffectiveLayout).toBe("stacked");
    expect(field.dataset.formEffectiveColon).toBe("false");
    await act(async () => {
      width = 160;
      for (let measurement = 0; measurement < 4; measurement += 1) {
        resize.forEach((listener) => listener());
      }
    });
    expect(field.dataset.formEffectiveLayout).toBe("stacked");
    expect(input.style.minWidth).toBe("min(240px, 100%)");
    expect(resize.size).toBe(observerCount);
    await act(async () => {
      width = 364;
      resize.forEach((listener) => listener());
    });
    expect(field.dataset.formEffectiveLayout).toBe("horizontal");
    await act(async () => {
      width = 600;
      resize.forEach((listener) => listener());
    });
    expect(field.dataset.formEffectiveLayout).toBe("horizontal");
    expect(field.dataset.formEffectiveColon).toBe("true");
    expect(document.querySelector("input")).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("Retained draft");
    expect(document.querySelector("[data-layout-model]")?.textContent).toBe(
      '{"name":"Retained draft"}',
    );
  },
);

it("remeasures marker and colon intent without a resize notification", async () => {
  await mount({ layout: "inline" });
  const field = document.querySelector<HTMLElement>("[data-form-field]");
  await act(async () => {
    width = 280;
    resize.forEach((listener) => listener());
  });
  expect(field?.dataset.formEffectiveLayout).toBe("inline");
  await act(async () =>
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      preferences: { ...DEFAULT_APPEARANCE, form: { requiredMark: "tag" } },
    }),
  );
  expect(field?.dataset.formEffectiveLayout).toBe("stacked");
  await act(async () =>
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      preferences: { ...DEFAULT_APPEARANCE, form: { requiredMark: "hidden", hasColon: false } },
    }),
  );
  expect(field?.dataset.formEffectiveLayout).toBe("inline");
});

it.each(["themeProfile", "fontSize"] as const)(
  "remeasures cached typography when ambient %s changes without font or box events",
  async (property) => {
    await mount({ labelWrap: "ellipsis" });
    let textWidth = 100;
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.hasAttribute("data-form-label-name") ? textWidth : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.hasAttribute("data-form-label-name") ? 112 : 0;
    });
    await act(async () => resize.forEach((listener) => listener()));
    const input = document.querySelector<HTMLInputElement>("input");
    await act(async () => input?.focus());
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).toBeNull();
    textWidth = 200;
    await act(async () =>
      applyAccountAppearance({
        id: "one",
        isPasswordSetupRequired: false,
        preferences: {
          ...DEFAULT_APPEARANCE,
          ...(property === "themeProfile"
            ? { themePreset: "native-desk" }
            : { tokens: { ...DEFAULT_APPEARANCE.tokens, typography: { rootFontSizePx: 20 } } }),
        },
      }),
    );
    await vi.waitFor(() =>
      expect(document.querySelector('[data-slot="tooltip-content"][data-open]')?.textContent).toBe(
        "Long name",
      ),
    );
    expect(document.querySelector("input")).toBe(input);
    expect(document.activeElement).toBe(input);
  },
);

it("dismisses full-name discovery with Escape while retaining the dirty focused input, then rediscovers on new focus", async () => {
  await mount({ labelWrap: "ellipsis" });
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 200 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 112 : 0;
  });
  await act(async () => resize.forEach((listener) => listener()));
  const input = document.querySelector<HTMLInputElement>("input");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "Draft");
    input?.dispatchEvent(new Event("input", { bubbles: true }));
    input?.focus();
  });
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).not.toBeNull(),
  );
  await act(async () =>
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).toBeNull(),
  );
  expect(document.activeElement).toBe(input);
  expect(input?.value).toBe("Draft");
  expect(document.querySelector("input")).toBe(input);
  await act(async () => input?.blur());
  await act(async () => input?.focus());
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).not.toBeNull(),
  );
});

it("associates invalid compound feedback and required/help descriptions only with the actual group", async () => {
  await mount();
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <PreferenceConfigProvider>
          <FormField
            label="Members"
            required
            isGroup
            invalid
            disabled
            aria-describedby="members-help"
            error="Choose a member"
          >
            <p id="members-help">Select from this page</p>
            <Checkbox aria-label="First person" />
          </FormField>
        </PreferenceConfigProvider>
      </I18nextProvider>,
    ),
  );
  const group = document.querySelector('[role="group"]');
  expect(group?.getAttribute("aria-invalid")).toBe("true");
  expect(group?.getAttribute("aria-disabled")).toBe("true");
  const descriptions = group
    ?.getAttribute("aria-describedby")
    ?.split(" ")
    .map((id) => document.getElementById(id)?.textContent);
  expect(descriptions).toStrictEqual(["Required", "Select from this page", "Choose a member"]);
  const checkbox = document.querySelector('[role="checkbox"]');
  expect(checkbox?.getAttribute("aria-label")).toBe("First person");
  expect(checkbox?.getAttribute("aria-describedby")).not.toBe(
    group?.getAttribute("aria-describedby"),
  );
});

it("retains hover discovery while moving from the label into its popup and can rediscover after dismissal", async () => {
  await mount({ labelWrap: "ellipsis" });
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 200 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 112 : 0;
  });
  await act(async () => resize.forEach((listener) => listener()));
  const trigger = document.querySelector('[data-slot="tooltip-trigger"]');
  await act(async () => trigger?.dispatchEvent(new MouseEvent("mouseenter")));
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).not.toBeNull(),
  );
  const popup = document.querySelector('[data-slot="tooltip-content"][data-open]');
  await act(async () => {
    trigger?.dispatchEvent(new MouseEvent("mouseleave", { relatedTarget: popup }));
    popup?.dispatchEvent(new MouseEvent("mouseenter", { relatedTarget: trigger }));
  });
  expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).toBe(popup);
  expect(popup?.getAttribute("tabindex")).not.toBe("0");
  await act(async () =>
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).toBeNull(),
  );
  await act(async () =>
    trigger?.dispatchEvent(new MouseEvent("mouseleave", { relatedTarget: document.body })),
  );
  await act(async () => trigger?.dispatchEvent(new MouseEvent("mouseenter")));
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).not.toBeNull(),
  );
});

it("leaves nested Select portal focus and Escape with the original popup owner", async () => {
  await mount();
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 200 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 112 : 0;
  });
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <PreferenceConfigProvider>
          <FormPresentation profile={{ labelWrap: "ellipsis" }}>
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
          </FormPresentation>
        </PreferenceConfigProvider>
      </I18nextProvider>,
    ),
  );
  const trigger = document.querySelector<HTMLButtonElement>('[data-slot="select-trigger"]');
  const field = trigger?.closest("[data-form-field]");
  await act(async () => trigger?.focus());
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).not.toBeNull(),
  );
  await act(async () => trigger?.click());
  const popup = document.querySelector<HTMLElement>('[data-slot="select-content"]');
  if (!popup || !field) {
    throw new Error("Expected the real Select portal");
  }
  await act(async () => popup.focus());
  expect(field.contains(document.activeElement)).toBe(false);
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).toBeNull(),
  );
  await act(async () =>
    popup.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  await vi.waitFor(() => expect(trigger?.getAttribute("aria-expanded")).toBe("false"));
  expect(trigger?.textContent).toContain("First");
  expect(document.querySelector('[data-slot="select-trigger"]')).toBe(trigger);
});
