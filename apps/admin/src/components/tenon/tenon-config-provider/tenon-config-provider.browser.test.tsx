import { useForm } from "@tanstack/react-form";
import { useLayoutEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DEFAULT_TENON_CONFIG, resolveTenonConfig } from "#/lib/utils/tenon-config.util.ts";

import { useTenonConfig } from "./hooks/use-tenon-config.ts";
import { TenonConfigProvider } from "./tenon-config-provider.tsx";

// The Provider writes the document root and keeps it after unmounting; each test restores it.
let rootAttributes: { name: string; value: string }[] = [];
beforeEach(() => {
  rootAttributes = Array.from(document.documentElement.attributes, ({ name, value }) => ({
    name,
    value,
  }));
});
afterEach(async () => {
  for (const { name } of Array.from(document.documentElement.attributes)) {
    document.documentElement.removeAttribute(name);
  }
  for (const { name, value } of rootAttributes) {
    document.documentElement.setAttribute(name, value);
  }
  // An empty list would drop the project's reduced motion along with this file's override.
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  vi.restoreAllMocks();
});

it("returns defaults without a Provider or DOM write", async () => {
  const apply = vi.spyOn(document.documentElement.style, "setProperty");
  const style = document.documentElement.getAttribute("style");
  function Read() {
    const config = useTenonConfig();
    return <span>{config.tokens.colors.primary}</span>;
  }
  const screen = await render(<Read />);
  await expect.element(screen.getByText(DEFAULT_TENON_CONFIG.tokens.colors.primary)).toBeVisible();
  expect(screen.container.textContent).toBe(DEFAULT_TENON_CONFIG.tokens.colors.primary);
  expect(apply).not.toHaveBeenCalled();
  expect(document.documentElement.getAttribute("style")).toBe(style);
});

it("reactively applies direct config and local Form defaults while retaining native state/focus/submission", async () => {
  // The old media stub answered every query false: a wide, fine-pointer screen with motion allowed.
  await page.viewport(1280, 800);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
  const submitted = vi.fn<(value: { name: string }) => void>();
  function useBusinessForm() {
    return useForm({ defaultValues: { name: "" }, onSubmit: ({ value }) => submitted(value) });
  }
  let business: ReturnType<typeof useBusinessForm> | undefined;
  function Business() {
    const form = useBusinessForm();
    useLayoutEffect(() => {
      business = form;
    }, [form]);
    const { TenonFormInput } = useTenonFormFields(form);
    return (
      <TenonFormConfigProvider labelWidth={0} hasColon={false}>
        <TenonForm form={form}>
          <TenonFormInput name="name" label="Name" />
          <button type="submit">Save</button>
        </TenonForm>
      </TenonFormConfigProvider>
    );
  }
  const i18n = createI18n();
  const first = resolveTenonConfig({}, { form: { size: "small", labelWidth: "auto" } });
  const tree = (config: typeof first) => (
    <I18nextProvider i18n={i18n}>
      <TenonConfigProvider config={config}>
        <Business />
      </TenonConfigProvider>
    </I18nextProvider>
  );
  const screen = await render(tree(first));
  const input = screen.getByRole("textbox", { name: "Name" });
  await userEvent.fill(input, "Unsaved name");
  if (!business) {
    throw new Error("Expected business form");
  }
  const form = business;
  // A business error the form API sets, as a server reply would.
  form.setFieldMeta("name", (meta) => ({
    ...meta,
    isTouched: true,
    errorMap: { onChange: "Business error" },
  }));
  await expect.element(screen.getByText("Business error", { exact: true })).toBeVisible();
  const native = input.element();
  // The stylesheet reads the field's size, label width and colon from its row.
  const row = native.closest<HTMLElement>("[data-form-field]");
  expect(row?.dataset.formSize).toBe("small");
  expect(row?.style.getPropertyValue("--form-label-width")).toBe("0px");
  expect(row?.dataset.formEffectiveColon).toBe("false");
  const smallHeight = native.getBoundingClientRect().height;
  // The label track and the label's visible text, colon mark included when shown.
  const labelColumn = () =>
    row ? getComputedStyle(row).gridTemplateColumns.split(" ")[0] : undefined;
  const label = () => row?.querySelector("label");
  expect(labelColumn()).toBe("0px");
  expect(label()?.innerText).toBe("Name");
  await screen.rerender(
    tree(
      resolveTenonConfig(
        {},
        {
          themeMode: "dark",
          tokens: {
            colors: { primary: "#108846" },
            typography: { fontFamily: '"Mona Sans VF"' },
            radius: { basePx: 0 },
          },
          layout: { isTabBarVisible: false },
          form: {
            size: "large",
            labelWidth: 113,
            hasColon: true,
            select: { virtual: true },
            upload: { maxFileCount: 0 },
          },
        },
      ),
    ),
  );
  await expect.poll(() => row?.dataset.formSize).toBe("large");
  // Large controls are taller; the local label width and colon still win over the global ones.
  expect([smallHeight, native.getBoundingClientRect().height]).toStrictEqual([28, 36]);
  expect(labelColumn()).toBe("0px");
  expect(label()?.innerText).toBe("Name");
  expect(row?.style.getPropertyValue("--form-label-width")).toBe("0px");
  expect(row?.dataset.formEffectiveColon).toBe("false");
  expect(input.element()).toBe(native);
  await expect.element(input).toHaveValue("Unsaved name");
  await expect.element(input).toHaveFocus();
  await expect.element(screen.getByText("Business error", { exact: true })).toBeVisible();
  expect(document.documentElement.style.getPropertyValue("--radius")).toBe("0px");
  expect(document.documentElement.dataset.radiusZero).toBe("true");
  expect(document.documentElement.hasAttribute("data-appearance-profile")).toBe(false);
  form.setFieldMeta("name", (meta) => ({ ...meta, errorMap: {} }));
  await expect.element(screen.getByText("Business error", { exact: true })).not.toBeInTheDocument();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => submitted.mock.calls).toStrictEqual([[{ name: "Unsaved name" }]]);
});

it("commits configured font and gap before descendant layout measurements on mount and update", async () => {
  const measurements: { gap: string; font: string }[] = [];
  function MeasureConfiguredGeometry() {
    const config = useTenonConfig();
    useLayoutEffect(() => {
      const style = getComputedStyle(document.documentElement);
      measurements.push({
        gap: style.getPropertyValue("--tn-float-gap"),
        font: style.getPropertyValue("--tn-font-family"),
      });
    }, [config.tokens.floating.gapPx, config.tokens.typography.fontFamily]);
    return null;
  }
  const screen = await render(
    <TenonConfigProvider config={{}}>
      <MeasureConfiguredGeometry />
    </TenonConfigProvider>,
  );
  await screen.rerender(
    <TenonConfigProvider
      config={{
        tokens: { floating: { gapPx: 8 }, typography: { fontFamily: '"Mona Sans VF"' } },
      }}
    >
      <MeasureConfiguredGeometry />
    </TenonConfigProvider>,
  );
  await expect.poll(() => measurements).toHaveLength(2);
  expect(measurements).toStrictEqual([
    { gap: "12px", font: '"Geist Variable"' },
    { gap: "8px", font: '"Mona Sans VF"' },
  ]);
});
