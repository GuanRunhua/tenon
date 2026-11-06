import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRef, StrictMode } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createPageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import type { PageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { TenonStepsForm } from "./tenon-steps-form.tsx";
import type { TenonStepsFormHandle } from "./tenon-steps-form.tsx";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000095",
  name: "Wizard reviewer",
  email: "wizard@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
const steps = createRef<TenonStepsFormHandle>();
let confirmations: PromiseWithResolvers<boolean>[] = [];

beforeEach(() => {
  confirmations = [];
});

// A protected two-step wizard whose write the steps acknowledge at once.
function Wizard() {
  const form = useForm({
    defaultValues: { name: "" },
    onSubmit: async () => {
      await steps.current?.prepareSuccess()?.();
    },
  });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonStepsForm
      form={form}
      ref={steps}
      warnWhenUnsavedChanges
      renderSuccess={({ reset }) => (
        <button type="button" onClick={() => reset()}>
          Create another
        </button>
      )}
      steps={[
        {
          id: "basics",
          title: "Basics",
          fields: ["name"],
          render: () => <TenonFormInput name="name" label="Name" />,
        },
        { id: "confirm", title: "Confirm", render: ({ values }) => <output>{values.name}</output> },
      ]}
    />
  );
}
async function mount() {
  const queryClient = new QueryClient();
  setCachedAccount(queryClient, ACCOUNT);
  const scope = createPageGuardScope(() => {
    const decision = Promise.withResolvers<boolean>();
    confirmations.push(decision);
    return decision.promise;
  });
  await render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={createI18n()}>
          <PageGuardContext value={scope}>
            <Wizard />
          </PageGuardContext>
        </I18nextProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
  return scope;
}
const name = page.getByRole("textbox", { name: "Name" });
const createAnother = page.getByRole("button", { name: "Create another" });
// A local replacement that declines any prompt it opens: true when it went ahead without one.
async function leave(scope: PageGuardScope) {
  const asked = confirmations.length;
  const departure = scope.runLocal(undefined, () => {});
  confirmations[asked]?.resolve(false);
  return departure;
}

it("asks for a dirty wizard, releases it in the success state and protects again after a reset", async () => {
  const scope = await mount();
  await userEvent.fill(name, "Northwind");
  await expect.poll(() => scope.hasProtection()).toBe(true);
  expect(await leave(scope)).toBe(false);
  expect(confirmations).toHaveLength(1);
  expect(await steps.current?.next()).toBe(true);
  await steps.current?.submit();
  await expect.element(createAnother).toBeVisible();
  expect(page.getByRole("button").elements()).toHaveLength(1);
  // The submitted values stay in the native form, yet nothing is unsaved.
  expect(scope.hasProtection()).toBe(false);
  expect(await leave(scope)).toBe(true);
  expect(confirmations).toHaveLength(1);
  await userEvent.click(createAnother);
  await expect.element(name).toHaveValue("");
  await userEvent.fill(name, "Another");
  await expect.poll(() => scope.hasProtection()).toBe(true);
  expect(await leave(scope)).toBe(false);
  expect(confirmations).toHaveLength(2);
});
