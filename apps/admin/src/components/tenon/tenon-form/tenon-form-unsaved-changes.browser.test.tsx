import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useLayoutEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createPageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import type { PageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import type { PageGuardTarget } from "#/lib/types/page-guard.types.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { useTenonFormFields } from "./hooks/use-tenon-form-fields.tsx";
import { useTenonFormScope } from "./hooks/use-tenon-form-scope.ts";
import { TenonForm } from "./tenon-form.tsx";
import type { TenonFormUnsavedChangesWarning } from "./tenon-form.tsx";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000096",
  name: "Form reviewer",
  email: "form@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
const DEFAULTS: { name: string; budget: number | null } = { name: "Original", budget: 7 };
const i18n = createI18n();
let confirmations: PromiseWithResolvers<boolean>[] = [];
let submission: PromiseWithResolvers<void> | undefined;
let submits = 0;
let memberResets = 0;
let noteInputs = 0;

beforeEach(() => {
  confirmations = [];
  submission = undefined;
  submits = 0;
  memberResets = 0;
  noteInputs = 0;
  nativeForm = undefined;
});

// A member's view cleanup, which only TenonForm's semantic reset runs.
function MemberReset({ store }: { store: object }) {
  const scope = useTenonFormScope(store);
  useLayoutEffect(
    () =>
      scope.registerReset(() => {
        memberResets += 1;
      }),
    [scope],
  );
  return null;
}
function useHarnessForm() {
  return useForm({
    defaultValues: DEFAULTS,
    onSubmit: async () => {
      submits += 1;
      await submission?.promise;
    },
  });
}
let nativeForm: ReturnType<typeof useHarnessForm> | undefined;
function Harness({ warning }: { warning?: TenonFormUnsavedChangesWarning }) {
  const form = useHarnessForm();
  useLayoutEffect(() => {
    nativeForm = form;
  }, [form]);
  const { TenonFormInput, TenonFormNumberInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} layout="vertical" warnWhenUnsavedChanges={warning}>
      <TenonFormInput name="name" label="Name" />
      <TenonFormNumberInput name="budget" label="Budget" allowNegative />
      <MemberReset store={form.store} />
      {/* A page's own control, which the seal leaves enabled, so its input reaches the form. */}
      <input
        aria-label="Note"
        onInput={() => {
          noteInputs += 1;
        }}
      />
      <button type="submit">Save</button>
      <button type="reset">Reset</button>
    </TenonForm>
  );
}

// The real native Form under a cached session and a page guard whose prompt the test answers.
async function mount(warning?: TenonFormUnsavedChangesWarning, hasProvider = true) {
  const queryClient = new QueryClient();
  setCachedAccount(queryClient, ACCOUNT);
  const scope = createPageGuardScope(() => {
    const decision = Promise.withResolvers<boolean>();
    confirmations.push(decision);
    return decision.promise;
  });
  const screen = await render(tree(scope, queryClient, warning, hasProvider));
  return { scope, queryClient, screen };
}
function tree(
  scope: PageGuardScope,
  queryClient: QueryClient,
  warning: TenonFormUnsavedChangesWarning | undefined,
  hasProvider = true,
) {
  const form = <Harness warning={warning} />;
  return (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          {hasProvider ? <PageGuardContext value={scope}>{form}</PageGuardContext> : form}
        </I18nextProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}
const nameInput = page.getByRole("textbox", { name: "Name" });
const budgetInput = page.getByRole("textbox", { name: "Budget" });
// A local replacement through the shared scope, answering the prompt it opens: true when it went
// ahead. A dirty owner's prompt opens synchronously with the decision.
async function leave(scope: PageGuardScope, answer = false) {
  const asked = confirmations.length;
  const departure = scope.runLocal(undefined, () => {});
  confirmations[asked]?.resolve(answer);
  return departure;
}

it("leaves a clean form, and an edit reverted to its default, without asking", async () => {
  const { scope } = await mount(true);
  expect(await leave(scope)).toBe(true);
  await userEvent.fill(nameInput, "Changed");
  await expect.poll(() => scope.hasProtection()).toBe(true);
  await userEvent.fill(nameInput, "Original");
  await expect.poll(() => scope.hasProtection()).toBe(false);
  expect(await leave(scope)).toBe(true);
  expect(confirmations).toHaveLength(0);
  expect(memberResets).toBe(0);
});

it("asks for a dirty form, keeps it on Keep editing and discards it through the semantic reset", async () => {
  const { scope } = await mount(true);
  await userEvent.fill(nameInput, "Changed");
  await expect.poll(() => scope.hasProtection()).toBe(true);
  expect(await leave(scope, false)).toBe(false);
  expect(confirmations).toHaveLength(1);
  await expect.element(nameInput).toHaveValue("Changed");
  expect(memberResets).toBe(0);
  expect(await leave(scope, true)).toBe(true);
  expect(confirmations).toHaveLength(2);
  await expect.element(nameInput).toHaveValue("Original");
  expect(memberResets).toBe(1);
  expect(scope.isSealed()).toBe(false);
});

it("asks for an unfinished control draft that has not changed the value", async () => {
  const { scope } = await mount(true);
  // Select-all plus a keystroke; focus stays in the field, so blur cannot settle the draft.
  await userEvent.tripleClick(budgetInput);
  await userEvent.keyboard("-");
  await expect.element(budgetInput).toHaveValue("-");
  await expect.poll(() => scope.hasProtection()).toBe(true);
  expect(await leave(scope, false)).toBe(false);
  expect(confirmations).toHaveLength(1);
  await expect.element(budgetInput).toHaveValue("-");
});

it("refuses to leave while the form is submitting", async () => {
  const { scope } = await mount(true);
  submission = Promise.withResolvers();
  await userEvent.fill(nameInput, "Changed");
  await userEvent.click(page.getByRole("button", { name: "Save" }));
  await expect.poll(() => submits).toBe(1);
  expect(await leave(scope)).toBe(false);
  expect(confirmations).toHaveLength(0);
  await expect.element(nameInput).toHaveValue("Changed");
  submission.resolve();
});

it("asks only for the targets affects selects, reading a new closure without re-registering", async () => {
  const targets: PageGuardTarget["kind"][] = [];
  const affects = (target: PageGuardTarget) => {
    targets.push(target.kind);
    return target.kind === "refresh";
  };
  const { scope, queryClient, screen } = await mount({ affects });
  await userEvent.fill(nameInput, "Changed");
  await expect.poll(() => scope.hasProtection()).toBe(true);
  expect(await leave(scope)).toBe(true);
  expect(confirmations).toHaveLength(0);
  await expect.element(nameInput).toHaveValue("Changed");
  const refresh = scope.prepare(undefined, { kind: "refresh" });
  expect(confirmations).toHaveLength(1);
  // A rerender with a new closure keeps the registration, so the open decision stays current.
  await screen.rerender(tree(scope, queryClient, { affects: (target) => affects(target) }));
  confirmations[0]?.resolve(true);
  const approval = await refresh;
  expect(approval).toBeDefined();
  if (approval) {
    scope.finish(approval);
  }
  expect(targets).toStrictEqual(["local", "refresh"]);
});

it("refuses input, submit and reset and disables the members while the page guard is sealed", async () => {
  const { scope } = await mount(true);
  const approval = await scope.prepare(undefined, { kind: "refresh" });
  expect(scope.isSealed()).toBe(true);
  // Members render disabled; input from a control the seal leaves enabled stops at the form.
  await expect.element(nameInput).toBeDisabled();
  await userEvent.type(page.getByRole("textbox", { name: "Note" }), "Sealed");
  expect(noteInputs).toBe(0);
  expect(nativeForm?.store.get().values.name).toBe("Original");
  await userEvent.click(page.getByRole("button", { name: "Save" }));
  // A native attempt counts itself before any await, so a refused submit leaves the count at 0.
  expect(nativeForm?.store.get().submissionAttempts).toBe(0);
  await userEvent.click(page.getByRole("button", { name: "Reset" }));
  expect(submits).toBe(0);
  expect(memberResets).toBe(0);
  if (approval) {
    scope.finish(approval);
  }
  await expect.element(nameInput).toBeEnabled();
  await userEvent.fill(nameInput, "Open again");
  await expect.poll(() => nativeForm?.store.get().values.name).toBe("Open again");
  await userEvent.type(page.getByRole("textbox", { name: "Note" }), "!");
  expect(noteInputs).toBe(1);
});

it("registers nothing and needs no page guard without the prop", async () => {
  const { scope, screen } = await mount();
  await userEvent.fill(nameInput, "Changed");
  await expect.poll(() => nativeForm?.store.get().values.name).toBe("Changed");
  expect(scope.hasProtection()).toBe(false);
  expect(await leave(scope)).toBe(true);
  expect(confirmations).toHaveLength(0);
  await screen.unmount();
  await mount(undefined, false);
  await userEvent.fill(nameInput, "Outside a page guard");
  await expect.element(nameInput).toHaveValue("Outside a page guard");
});
