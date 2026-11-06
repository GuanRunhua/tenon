import { StrictMode, useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { useTenonDrawerForm } from "#/components/tenon/tenon-drawer-form/hooks/use-tenon-drawer-form.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonFormScope } from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import type {
  TenonFormScope,
  TenonFormSubmitStatus,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonManagedSubmitMeta } from "#/components/tenon/tenon-form/types/tenon-form-feedback.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { findOverlayForm } from "../utils/overlay-form-registry.util.ts";

// The overlay hooks' runtime record of each submission; their type-level consumers are in
// tenon-overlay-form-hook-types.factory.test.tsx.

type Model = { name: string; email: string };
type Submission = {
  value: Model;
  meta: TenonManagedSubmitMeta<undefined>;
  formApi: { reset: () => void };
};
type Respond = (submission: Submission) => unknown;
type PortForm = {
  store: { get: () => { submissionAttempts: number } };
  handleSubmit: () => Promise<void>;
};
const DEFAULTS: Model = { name: "Sam", email: "sam@example.test" };
const i18n = createI18n();
const writes: Model[] = [];
let port: { scope: TenonFormScope; form: PortForm } | undefined;
afterEach(() => {
  port = undefined;
  writes.length = 0;
});

// A dialog form whose business onSubmit records the write, then answers as the test asks.
function Harness({ respond }: { respond: Respond }) {
  const form = useTenonDialogForm({
    defaultValues: DEFAULTS,
    errorFields: { EMAIL_TAKEN: "email" },
    onSubmit: (submission) => {
      writes.push(submission.value);
      return respond(submission);
    },
  });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormInput
        name="name"
        label="Name"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Name required") }}
      />
      <TenonFormInput name="email" label="Email" />
      <ScopePort form={form} />
    </TenonForm>
  );
}

// The Form's scope, which a container submits through, and the native form for raw calls.
function ScopePort({ form }: { form: PortForm }) {
  const scope = useTenonFormScope(form.store);
  useEffect(() => {
    port = { scope, form };
  }, [scope, form]);
  return null;
}

function mount(element: ReactNode) {
  return render(element, {
    wrapper: ({ children }) => <I18nextProvider i18n={i18n}>{children}</I18nextProvider>,
  });
}
// The Form's scope, which a container submits through, once the Form has published it.
async function mountedPort() {
  await expect.poll(() => port).toBeDefined();
  if (!port) {
    throw new Error("Form scope missing");
  }
  return port;
}
async function outcomes() {
  const registration = findOverlayForm((await mountedPort()).form);
  if (!registration) {
    throw new Error("Overlay registration missing");
  }
  return registration.outcomes;
}
// Submits through the Form's scope, as an owning container does.
async function submitThroughForm() {
  return (await mountedPort()).scope.submitWithStatus();
}
const nameInput = page.getByRole("textbox", { name: "Name" });
// A field's error has no role of its own: the error slot inside the field's row.
function fieldError(label: string) {
  return page
    .getByRole("textbox", { name: label })
    .element()
    .closest("[data-form-field]")
    ?.querySelector('[data-slot="field-error"]')?.textContent;
}
// A late result would render in the commit after it; wait one frame past that commit.
function nextFrames() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}
function emailTaken() {
  return new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
}

it("records a completed invocation under the native attempt its submission ran", async () => {
  await mount(
    <StrictMode>
      <Harness respond={() => undefined} />
    </StrictMode>,
  );
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect(writes).toHaveLength(1);
  expect((await outcomes()).take(1)).toBe("completed");
  // An outcome is read once.
  expect((await outcomes()).take(1)).toBeUndefined();
});

it("records an explicit false as kept-open, also after a native reset inside onSubmit", async () => {
  const screen = await mount(
    <Harness
      respond={({ formApi }) => {
        formApi.reset();
        return false;
      }}
    />,
  );
  await userEvent.fill(nameInput, "Alex");
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect((await outcomes()).take(1)).toBe("kept-open");
  expect(writes.map(({ name }) => name)).toStrictEqual(["Alex"]);
  await expect.element(nameInput).toHaveValue("Sam");
  // The native reset restarted the attempt count; the next attempt still reads its own outcome
  // through the latest business callback.
  await screen.rerender(<Harness respond={() => undefined} />);
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect((await outcomes()).take(1)).toBe("completed");
});

it("records a captured server failure, whether thrown or reported by business code", async () => {
  const screen = await mount(
    <Harness
      respond={() => {
        throw emailTaken();
      }}
    />,
  );
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: true });
  expect((await outcomes()).take(1)).toBe("captured-failure");
  await expect.poll(() => fieldError("Email")).toBe(i18n.t("errors.emailTaken"));
  // A failure business code reports itself keeps the overlay open even after normal completion.
  await screen.rerender(
    <Harness
      respond={({ meta }) => {
        meta.reportFailure(emailTaken());
      }}
    />,
  );
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 2, isFailed: true });
  expect((await outcomes()).take(2)).toBe("captured-failure");
  await expect.poll(() => fieldError("Email")).toBe(i18n.t("errors.emailTaken"));
});

it("records an escaped failure when a raw native submission's reporter rethrows it", async () => {
  const failure = new Error("Raw write failed");
  const screen = await mount(
    <Harness
      respond={() => {
        throw failure;
      }}
    />,
  );
  const rejection = await (await mountedPort()).form.handleSubmit().then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(rejection).toBe(failure);
  expect((await outcomes()).take(1)).toBe("escaped");
  // A raw native call stays native: nothing enters the managed feedback.
  await nextFrames();
  expect(screen.container.querySelector('[data-slot="form-summary"]')?.textContent).toBe("");
});

it("records nothing when validation stops the submission before business code", async () => {
  await mount(<Harness respond={() => undefined} />);
  await userEvent.clear(nameInput);
  await expect.element(nameInput).toHaveValue("");
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: true });
  expect(writes).toHaveLength(0);
  expect((await outcomes()).take(1)).toBeUndefined();
});

it("drops a retired attempt's late failure and reads the newer attempt's own outcome", async () => {
  let rejectFirst: (error: unknown) => void = () => {};
  const responses: Respond[] = [
    () =>
      new Promise((_resolve, reject) => {
        rejectFirst = reject;
      }),
    () => undefined,
  ];
  await mount(<Harness respond={(submission) => responses.shift()?.(submission)} />);
  const first = submitThroughForm();
  // Native submit validation runs first, so the write starts a few ticks later.
  await expect.poll(() => writes).toHaveLength(1);
  // A newer attempt retires the pending one.
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 2, isFailed: false });
  expect((await outcomes()).take(2)).toBe("completed");
  rejectFirst(emailTaken());
  const firstStatus: TenonFormSubmitStatus = await first;
  expect(firstStatus).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect((await outcomes()).take(1)).toBeUndefined();
  await nextFrames();
  expect(fieldError("Email")).toBeUndefined();
});

it("drops the completion of an attempt that a Reset retired", async () => {
  let completeFirst: () => void = () => {};
  await mount(
    <Harness
      respond={() =>
        new Promise<void>((resolve) => {
          completeFirst = resolve;
        })
      }
    />,
  );
  const pending = submitThroughForm();
  // Native submit validation runs first, so the write starts a few ticks later.
  await expect.poll(() => writes).toHaveLength(1);
  (await mountedPort()).scope.reset();
  completeFirst();
  expect(await pending).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect((await outcomes()).take(1)).toBeUndefined();
});

it("registers each overlay form for its own container kind only", async () => {
  const forms = new Map<"dialog" | "drawer" | "page", { store: object }>();
  function Forms() {
    const dialog = useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => undefined });
    const drawer = useTenonDrawerForm({ defaultValues: DEFAULTS });
    const page = useTenonForm({ defaultValues: DEFAULTS, onSubmit: () => undefined });
    useEffect(() => {
      forms.set("dialog", dialog).set("drawer", drawer).set("page", page);
    }, [dialog, drawer, page]);
    return null;
  }
  // Each form's registration, failing when the form never rendered.
  function registration(name: "dialog" | "drawer" | "page") {
    const form = forms.get(name);
    if (!form) {
      throw new Error(`${name} form missing`);
    }
    return findOverlayForm(form);
  }
  await mount(<Forms />);
  await expect.poll(() => forms.size).toBe(3);
  expect(registration("dialog")).toStrictEqual({
    kind: "dialog",
    hasSubmit: true,
    outcomes: expect.any(Object),
  });
  expect(registration("drawer")).toStrictEqual({
    kind: "drawer",
    hasSubmit: false,
    outcomes: expect.any(Object),
  });
  expect(registration("page")).toBeUndefined();
});
