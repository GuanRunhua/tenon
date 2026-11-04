// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, StrictMode, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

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
let root: ReturnType<typeof createRoot> | undefined;
let confirmations: PromiseWithResolvers<boolean>[] = [];
let submission: PromiseWithResolvers<void> | undefined;
let submits = 0;
let memberResets = 0;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  confirmations = [];
  submission = undefined;
  submits = 0;
  memberResets = 0;
  nativeForm = undefined;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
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
  root ??= createRoot(document.body.appendChild(document.createElement("div")));
  await render(scope, queryClient, warning, hasProvider);
  return { scope, queryClient };
}
async function render(
  scope: PageGuardScope,
  queryClient: QueryClient,
  warning: TenonFormUnsavedChangesWarning | undefined,
  hasProvider = true,
) {
  const form = <Harness warning={warning} />;
  await act(async () =>
    root?.render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <I18nextProvider i18n={i18n}>
            {hasProvider ? <PageGuardContext value={scope}>{form}</PageGuardContext> : form}
          </I18nextProvider>
        </QueryClientProvider>
      </StrictMode>,
    ),
  );
}
function input(name: string) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}
function button(label: string) {
  const element = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === label,
  );
  if (!element) {
    throw new Error(`Button ${label} missing`);
  }
  return element;
}
async function type(name: string, value: string) {
  const element = input(name);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
// A local replacement through the shared scope, answering the prompt it opens: true when it went
// ahead. A dirty owner's prompt opens synchronously with the decision.
async function leave(scope: PageGuardScope, answer = false) {
  let result: boolean | undefined;
  await act(async () => {
    const asked = confirmations.length;
    const departure = scope.runLocal(undefined, () => {});
    confirmations[asked]?.resolve(answer);
    result = await departure;
  });
  return result;
}

it("leaves a clean form, and an edit reverted to its default, without asking", async () => {
  const { scope } = await mount(true);
  expect(await leave(scope)).toBe(true);
  await type("name", "Changed");
  await type("name", "Original");
  expect(scope.hasProtection()).toBe(false);
  expect(await leave(scope)).toBe(true);
  expect(confirmations).toHaveLength(0);
  expect(memberResets).toBe(0);
});

it("asks for a dirty form, keeps it on Keep editing and discards it through the semantic reset", async () => {
  const { scope } = await mount(true);
  await type("name", "Changed");
  expect(await leave(scope, false)).toBe(false);
  expect(confirmations).toHaveLength(1);
  expect(input("name").value).toBe("Changed");
  expect(memberResets).toBe(0);
  expect(await leave(scope, true)).toBe(true);
  expect(confirmations).toHaveLength(2);
  expect(input("name").value).toBe("Original");
  expect(memberResets).toBe(1);
  expect(scope.isSealed()).toBe(false);
});

it("asks for an unfinished control draft that has not changed the value", async () => {
  const { scope } = await mount(true);
  await type("budget", "-");
  expect(input("budget").value).toBe("-");
  expect(await leave(scope, false)).toBe(false);
  expect(confirmations).toHaveLength(1);
  expect(input("budget").value).toBe("-");
});

it("refuses to leave while the form is submitting", async () => {
  const { scope } = await mount(true);
  submission = Promise.withResolvers();
  await type("name", "Changed");
  await act(async () => button("Save").click());
  expect(submits).toBe(1);
  expect(await leave(scope)).toBe(false);
  expect(confirmations).toHaveLength(0);
  expect(input("name").value).toBe("Changed");
  await act(async () => submission?.resolve());
});

it("asks only for the targets affects selects, reading a new closure without re-registering", async () => {
  const targets: PageGuardTarget["kind"][] = [];
  const affects = (target: PageGuardTarget) => {
    targets.push(target.kind);
    return target.kind === "refresh";
  };
  const { scope, queryClient } = await mount({ affects });
  await type("name", "Changed");
  expect(await leave(scope)).toBe(true);
  expect(confirmations).toHaveLength(0);
  expect(input("name").value).toBe("Changed");
  const refresh = scope.prepare(undefined, { kind: "refresh" });
  expect(confirmations).toHaveLength(1);
  // A rerender with a new closure keeps the registration, so the open decision stays current.
  await render(scope, queryClient, { affects: (target) => affects(target) });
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
  let approval: Awaited<ReturnType<PageGuardScope["prepare"]>>;
  await act(async () => {
    approval = await scope.prepare(undefined, { kind: "refresh" });
  });
  expect(scope.isSealed()).toBe(true);
  expect(input("name").disabled).toBe(true);
  await type("name", "Sealed");
  expect(nativeForm?.store.get().values.name).toBe("Original");
  await act(async () => button("Save").click());
  expect(submits).toBe(0);
  await act(async () => button("Reset").click());
  expect(memberResets).toBe(0);
  await act(async () => {
    if (approval) {
      scope.finish(approval);
    }
  });
  expect(input("name").disabled).toBe(false);
  await type("name", "Open again");
  expect(nativeForm?.store.get().values.name).toBe("Open again");
});

it("registers nothing and needs no page guard without the prop", async () => {
  const { scope } = await mount();
  await type("name", "Changed");
  expect(scope.hasProtection()).toBe(false);
  expect(await leave(scope)).toBe(true);
  expect(confirmations).toHaveLength(0);
  await act(async () => root?.unmount());
  root = undefined;
  await mount(undefined, false);
  await type("name", "Outside a page guard");
  expect(input("name").value).toBe("Outside a page guard");
});
