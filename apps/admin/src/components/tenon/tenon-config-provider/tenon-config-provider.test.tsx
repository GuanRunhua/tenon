// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DEFAULT_TENON_CONFIG, resolveTenonConfig } from "#/lib/utils/tenon-config.util.ts";

import { useTenonConfig } from "./hooks/use-tenon-config.ts";
import { TenonConfigProvider } from "./tenon-config-provider.tsx";

it("returns defaults without a Provider or DOM write", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const apply = vi.spyOn(document.documentElement.style, "setProperty");
  function Read() {
    const config = useTenonConfig();
    return <span>{config.tokens.colors.primary}</span>;
  }
  await act(async () => root.render(<Read />));
  expect(container.textContent).toBe(DEFAULT_TENON_CONFIG.tokens.colors.primary);
  expect(apply).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("reactively applies direct config and local Form defaults while retaining native state/focus/submission", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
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
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const i18n = createI18n();
  const first = resolveTenonConfig({}, { form: { size: "small", labelWidth: "auto" } });
  const render = (config: typeof first) => (
    <I18nextProvider i18n={i18n}>
      <TenonConfigProvider config={config}>
        <Business />
      </TenonConfigProvider>
    </I18nextProvider>
  );
  await act(async () => root.render(render(first)));
  if (!business) {
    throw new Error("Expected business form");
  }
  const form = business;
  await act(async () => {
    form.setFieldValue("name", "Unsaved name");
    form.setFieldMeta("name", (meta) => ({
      ...meta,
      isTouched: true,
      errorMap: { onChange: "Business error" },
    }));
  });
  const input = container.querySelector("input");
  if (!input) {
    throw new Error("Expected native input");
  }
  input.focus();
  const row = input.closest<HTMLElement>("[data-form-field]");
  expect(row?.dataset.formSize).toBe("small");
  expect(row?.style.getPropertyValue("--form-label-width")).toBe("0px");
  expect(row?.dataset.formEffectiveColon).toBe("false");
  await act(async () =>
    root.render(
      render(
        resolveTenonConfig(
          {},
          {
            themeMode: "dark",
            tokens: {
              colors: { primary: "#108846" },
              typography: { fontFamily: '"Mona Sans VF"' },
              radius: { basePx: 0 },
            },
            layout: { tabs: false },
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
    ),
  );
  expect(row?.dataset.formSize).toBe("large");
  expect(row?.style.getPropertyValue("--form-label-width")).toBe("0px");
  expect(row?.dataset.formEffectiveColon).toBe("false");
  expect(container.querySelector("input")).toBe(input);
  expect(input.value).toBe("Unsaved name");
  expect(document.activeElement).toBe(input);
  expect(container.textContent).toContain("Business error");
  expect(document.documentElement.style.getPropertyValue("--radius")).toBe("0px");
  expect(document.documentElement.dataset.radiusZero).toBe("true");
  expect(document.documentElement.hasAttribute("data-appearance-profile")).toBe(false);
  await act(async () => {
    form.setFieldMeta("name", (meta) => ({ ...meta, errorMap: {} }));
    await form.handleSubmit();
  });
  expect(submitted).toHaveBeenCalledWith({ name: "Unsaved name" });
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("commits configured font and gap before descendant layout measurements on mount and update", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const measurements: { gap: string; font: string }[] = [];
  function MeasureConfiguredGeometry() {
    const config = useTenonConfig();
    useLayoutEffect(() => {
      const style = getComputedStyle(document.documentElement);
      measurements.push({
        gap: style.getPropertyValue("--float-gap"),
        font: style.getPropertyValue("--appearance-font"),
      });
    }, [config.tokens.floating.gapPx, config.tokens.typography.fontFamily]);
    return null;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <TenonConfigProvider config={{}}>
        <MeasureConfiguredGeometry />
      </TenonConfigProvider>,
    ),
  );
  await act(async () =>
    root.render(
      <TenonConfigProvider
        config={{
          tokens: { floating: { gapPx: 8 }, typography: { fontFamily: '"Mona Sans VF"' } },
        }}
      >
        <MeasureConfiguredGeometry />
      </TenonConfigProvider>,
    ),
  );
  expect(measurements).toStrictEqual([
    { gap: "12px", font: '"Geist Variable"' },
    { gap: "8px", font: '"Mona Sans VF"' },
  ]);
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
