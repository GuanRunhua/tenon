import { useForm } from "@tanstack/react-form";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonDateRange } from "#/components/tenon/tenon-form/types/tenon-form-date.types.ts";
import {
  deferred,
  field,
  harness,
  i18n,
  inputElement,
  mount,
  ORIGINAL,
  resetHarness,
  submissions,
  update,
} from "#test/date-picker-form.tsx";

const body = page.elementLocator(document.body);

afterEach(() => {
  resetHarness();
});

it("rechecks a draft introduced during field async validation", async () => {
  const pending = deferred();
  let started = false;
  await mount({
    fieldAsync: async () => {
      started = true;
      await pending.promise;
    },
  });
  const submission = harness.submit();
  // The native form starts async validators on a timer.
  await expect.poll(() => started).toBe(true);
  await userEvent.fill(field("when"), "bad");
  pending.finish();
  await submission;
  expect(submissions).toHaveLength(0);
});

it("rechecks the current model after field async validation", async () => {
  const pending = deferred();
  let started = false;
  await mount({
    fieldAsync: async () => {
      started = true;
      await pending.promise;
    },
  });
  const submission = harness.submit();
  await expect.poll(() => started).toBe(true);
  harness.setWhen(new Date(NaN));
  await expect.element(field("when")).toHaveValue("Invalid Date");
  pending.finish();
  await submission;
  expect(submissions).toHaveLength(0);
});

it("new native draft error blocks a pending form-level async success", async () => {
  const pending = deferred();
  const reached = deferred();
  await mount({
    formAsync: async () => {
      reached.finish();
      await pending.promise;
    },
  });
  const submission = harness.submit();
  await reached.promise;
  await userEvent.fill(field("when"), "bad");
  pending.finish();
  await submission;
  expect(submissions).toHaveLength(0);
});

it("semantic submit prioritizes a range draft over another invalid field", async () => {
  await mount({ minDate: "2026-02-02" });
  await userEvent.fill(field("days.to"), "unfinished");
  inputElement("days.to").form?.requestSubmit();
  await expect.element(field("days.from")).toHaveFocus();
  expect(submissions).toHaveLength(0);
});

const INVALID_CONFIGS = [
  { timeZone: "Definitely/Invalid" },
  { minDate: "2026-1-1" },
  { minDate: "2026-03-01", maxDate: "2026-02-01" },
];
it.each(INVALID_CONFIGS)("fails closed for invalid config %j and recovers", async (props) => {
  expect(INVALID_CONFIGS).toHaveLength(3);
  await mount(props);
  await harness.submit();
  expect(submissions).toHaveLength(0);
  expect(harness.read().when).toBe(ORIGINAL);
  await update({});
  await harness.submit();
  expect(submissions).toHaveLength(1);
});

it("hidden and read-only malformed data still block native submission", async () => {
  await mount();
  harness.setWhen(new Date(NaN));
  await expect.element(field("when")).toHaveValue("Invalid Date");
  await update({ hidden: true });
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await update({ readOnly: true });
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await expect.element(body).toMatchTextContent(/Enter a complete date/);
});

// These sync-only callers distinguish the generated async guard from explicit native asyncAlways precedence.
const business: { submit: () => Promise<void>; syncCalls: number; submissions: number } = {
  submit: () => Promise.resolve(),
  syncCalls: 0,
  submissions: 0,
};
function SyncBusinessHarness({
  isRange,
  explicitAsync = false,
  schema = false,
}: {
  isRange: boolean;
  explicitAsync?: boolean;
  schema?: boolean;
}) {
  const defaults: { when: Date; period: TenonDateRange<Date> } = {
    when: new Date("2026-02-01T00:00:00Z"),
    period: { from: new Date("2026-02-01T00:00:00Z"), to: new Date("2026-02-02T00:00:00Z") },
  };
  const form = useForm({
    defaultValues: defaults,
    onSubmit: () => {
      business.submissions += 1;
    },
  });
  const { TenonFormDatePicker, TenonFormDateRangePicker } = useTenonFormFields(form);
  useEffect(() => {
    business.submit = () => form.handleSubmit();
  }, [form]);
  const reject = () => {
    business.syncCalls += 1;
    return "Business rule rejected";
  };
  return (
    <TenonForm form={form} date={{ timeZone: "UTC", format: "yyyy-MM-dd" }}>
      {isRange && (
        <TenonFormDateRangePicker
          name="period"
          label="Business range"
          asyncAlways
          validators={{
            onSubmit: reject,
            onSubmitAsync: explicitAsync ? async () => undefined : undefined,
          }}
        />
      )}
      {!isRange && schema && (
        <TenonFormDatePicker
          name="when"
          label="Business date"
          asyncAlways
          validators={{ onSubmit: z.date().refine(() => false, "Business rule rejected") }}
        />
      )}
      {!isRange && !schema && (
        <TenonFormDatePicker
          name="when"
          label="Business date"
          asyncAlways
          validators={{
            onSubmit: reject,
            onSubmitAsync: explicitAsync ? async () => undefined : undefined,
          }}
        />
      )}
      <button type="submit">Business submit</button>
    </TenonForm>
  );
}
function withI18n(element: ReactNode) {
  return <I18nextProvider i18n={i18n}>{element}</I18nextProvider>;
}

const BUSINESS_CASES = [
  { isRange: false, semantic: false },
  { isRange: false, semantic: true },
  { isRange: true, semantic: false },
  { isRange: true, semantic: true },
];
it.each(BUSINESS_CASES)(
  "retains a sync-only business rejection through generated async guard: $isRange / $semantic",
  async ({ isRange, semantic }) => {
    expect(BUSINESS_CASES).toHaveLength(4);
    business.syncCalls = 0;
    business.submissions = 0;
    await render(withI18n(<SyncBusinessHarness isRange={isRange} />));
    if (semantic) {
      document.querySelector("form")?.requestSubmit();
    } else {
      await business.submit();
    }
    await expect.element(body).toMatchTextContent(/Business rule rejected/);
    expect(business.submissions).toBe(0);
    expect(business.syncCalls).toBe(1);
  },
);

it("retains sync Standard Schema rejection and leaves explicit asyncAlways success precedence native", async () => {
  business.submissions = 0;
  const screen = await render(withI18n(<SyncBusinessHarness isRange={false} schema />));
  await business.submit();
  expect(business.submissions).toBe(0);
  await expect.element(body).toMatchTextContent(/Check this field/);
  await screen.rerender(withI18n(<SyncBusinessHarness isRange={false} explicitAsync />));
  await business.submit();
  expect(business.submissions).toBe(1);
});
