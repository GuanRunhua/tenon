// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { act, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { DialogClose } from "#/components/ui/dialog.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException, TenonCommunicationException } from "@tenon/exceptions";

import { FormDialog } from "./form-dialog.tsx";
import type { FormAcknowledgement } from "./form-dialog.tsx";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Fields belong to the caller; the real shell owns validation, acknowledgement and close.
async function mountForm(
  submit: (
    value: { email: string },
    acknowledge: (value: FormAcknowledgement) => void,
  ) => Promise<void>,
  submitDisabled = false,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let change: ((value: string) => void) | undefined;
  const acknowledged = vi.fn<(value: FormAcknowledgement) => void>();
  const returnFocus = vi.fn<() => HTMLElement | null>(() =>
    document.querySelector<HTMLElement>("#opener"),
  );
  const Example = NiceModal.create(() => {
    const [showEmail, setShowEmail] = useState(true);
    const form = useForm({
      defaultValues: { email: "first@example.test" },
      validationLogic: revalidateLogic(),
      validators: { onDynamic: z.object({ email: z.email() }) },
    });
    useEffect(() => {
      change = (value) => form.setFieldValue("email", value);
    });
    return (
      <FormDialog
        form={form}
        title="Edit record"
        submitLabel="Save"
        submitDisabled={submitDisabled}
        onSubmit={submit}
        onAcknowledged={acknowledged}
        returnFocus={returnFocus}
        fieldErrors={{ EMAIL_TAKEN: "email" }}
      >
        <button type="button" onClick={() => setShowEmail(false)}>
          Hide email
        </button>
        {showEmail && (
          <form.Field name="email">
            {(field) => (
              <label>
                Email
                <input
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
                {field.state.meta.errors.length > 0 && <span data-field-error>Field rejected</span>}
              </label>
            )}
          </form.Field>
        )}
      </FormDialog>
    );
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  async function renderProvider(key: string) {
    await act(async () =>
      root?.render(
        <I18nextProvider i18n={createI18n()}>
          <StrictMode>
            <NiceModal.Provider key={key}>
              <button type="button" id="opener">
                Open
              </button>
            </NiceModal.Provider>
          </StrictMode>
        </I18nextProvider>,
      ),
    );
  }
  await renderProvider("first");
  let showing: Promise<unknown> | undefined;
  await act(async () => {
    showing = NiceModal.show(Example);
  });
  return {
    acknowledged,
    returnFocus,
    shown: () => {
      if (!showing) {
        throw new Error("Expected shown dialog promise");
      }
      return showing;
    },
    reopen: async () => {
      await renderProvider("second");
      await act(async () => {
        showing = NiceModal.show(Example);
      });
    },
    change: async (value: string) => {
      await act(async () => change?.(value));
    },
  };
}
function button(label: string) {
  const target = Array.from(document.querySelectorAll("button")).find(
    (item) => item.textContent === label,
  );
  if (!target) {
    throw new Error(`Expected ${label}`);
  }
  return target;
}
it("acknowledges a successful submit and closes through NiceModal", async () => {
  const fixture = await mountForm(async (_value, acknowledge) =>
    acknowledge({ rowId: "one", message: "Saved" }),
  );
  const closed = vi.fn<(value: unknown) => void>();
  void fixture.shown().then(closed);
  await act(async () => {});
  expect(closed).not.toHaveBeenCalled();
  await act(async () => button("Save").click());
  expect(fixture.acknowledged).toHaveBeenCalledWith({ rowId: "one", message: "Saved" });
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  expect(fixture.returnFocus).toHaveBeenCalled();
  expect(closed).toHaveBeenCalledWith(undefined);
});

it("does not let a retired pending form acknowledge or close a new Provider's dialog", async () => {
  const pending = Promise.withResolvers<void>();
  const fixture = await mountForm(async (_value, acknowledge) => {
    await pending.promise;
    acknowledge({ rowId: "one", message: "Saved" });
  });
  const firstShown = fixture.shown();
  const retired = vi.fn<(value: unknown) => void>();
  void firstShown.then(retired);
  await act(async () => button("Save").click());
  await fixture.reopen();
  expect(retired).toHaveBeenCalledWith(undefined);
  expect(fixture.shown()).not.toBe(firstShown);
  await act(async () => pending.resolve());
  expect(fixture.acknowledged).not.toHaveBeenCalled();
  expect(document.querySelector("[role=dialog]")).not.toBeNull();
  expect(button("Save").disabled).toBe(false);
});

it("keeps a result phase after acknowledgement and locks a post-ACK failure without discard", async () => {
  const submit = vi.fn<
    (value: { email: string }, acknowledge: (value: FormAcknowledgement) => void) => Promise<void>
  >(async (_value: { email: string }, acknowledge: (value: FormAcknowledgement) => void) => {
    acknowledge({ result: <div>Credential result</div> });
    throw new Error("Completion failed");
  });
  await mountForm(submit);
  await act(async () => button("Save").click());
  expect(document.body.textContent).toContain("Credential result");
  expect(document.body.textContent).toContain("Something went wrong");
  expect(document.querySelector("input")).toBeNull();
  expect(button("Close")).toBeDefined();
  await act(async () => button("Close").click());
  expect(document.body.textContent).not.toContain("Discard changes");
  expect(submit).toHaveBeenCalledOnce();
});

it("ignores result close while acknowledged completion is still pending", async () => {
  const pending = Promise.withResolvers<void>();
  await mountForm(async (_value, acknowledge) => {
    acknowledge({
      result: (close) => (
        <button type="button" onClick={close}>
          Done
        </button>
      ),
    });
    await pending.promise;
  });
  await act(async () => button("Save").click());
  await act(async () => button("Done").click());
  expect(document.querySelector("[role=dialog]")).not.toBeNull();
  await act(async () => pending.resolve());
  await act(async () => button("Done").click());
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
});

it("places registered server errors on fields and clears them permanently on edits", async () => {
  const fixture = await mountForm(async () => {
    throw new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
  });
  await act(async () => button("Save").click());
  expect(document.querySelector("[data-field-error]")).not.toBeNull();
  await fixture.change("second@example.test");
  expect(document.querySelector("[data-field-error]")).toBeNull();
  await fixture.change("first@example.test");
  expect(document.querySelector("[data-field-error]")).toBeNull();
});

it.each([
  new TenonCommunicationException("network"),
  new TenonRemoteException(TENON_ERRORS.USER_STATE_CONFLICT),
])("leaves submit available for rejected writes (%s)", async (error) => {
  const submit = vi.fn<() => Promise<void>>(async () => {
    throw error;
  });
  await mountForm(submit);
  await act(async () => button("Save").click());
  expect(button("Save").getAttribute("aria-disabled")).not.toBe("true");
  expect(button("Save").disabled).toBe(false);
  await act(async () => button("Save").click());
  expect(submit).toHaveBeenCalledTimes(2);
  expect(document.querySelector("input")?.disabled).toBe(false);
});

it("keeps pending drafts inside the dialog and asks before discarding dirty values", async () => {
  const pending = Promise.withResolvers<void>();
  const fixture = await mountForm(() => pending.promise);
  await fixture.change("changed@example.test");
  await act(async () => button("Cancel").click());
  expect(document.querySelector("[role=alertdialog]")).not.toBeNull();
  await act(async () => button("Keep editing").click());
  await act(async () => button("Save").click());
  expect(document.querySelector("fieldset")?.disabled).toBe(true);
  expect(button("Save").getAttribute("aria-busy")).toBe("true");
  await act(async () =>
    document
      .querySelector("[role=dialog]")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(document.querySelector("[role=dialog]")).not.toBeNull();
  await act(async () => pending.resolve());
});

it("keeps errors for unmounted controls visible at form level", async () => {
  await mountForm(async () => {
    throw new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
  });
  await act(async () => button("Hide email").click());
  await act(async () => button("Save").click());
  expect(document.body.textContent).toContain("This email address is already in use");
  expect(document.querySelector("[data-field-error]")).toBeNull();
});

it("honors an extra submit guard and preserves local schema validation", async () => {
  const submit = vi.fn<
    (value: { email: string }, acknowledge: (value: FormAcknowledgement) => void) => Promise<void>
  >(async () => {});
  await mountForm(submit, true);
  expect(button("Save").getAttribute("aria-disabled")).toBe("true");
  await act(async () => button("Save").click());
  expect(submit).not.toHaveBeenCalled();
  await act(async () => root?.unmount());
  const fixture = await mountForm(submit);
  await fixture.change("invalid-email");
  await act(async () => button("Save").click());
  expect(submit).not.toHaveBeenCalled();
  expect(document.querySelector("[data-field-error]")).not.toBeNull();
});

it("locks an acknowledged form after a later local failure and changes Cancel to Close", async () => {
  const submit = vi.fn<
    (value: { email: string }, acknowledge: (value: FormAcknowledgement) => void) => Promise<void>
  >(async (_value, acknowledge) => {
    acknowledge({ rowId: "one" });
    throw new Error("Local completion failed");
  });
  await mountForm(submit);
  await act(async () => button("Save").click());
  expect(document.querySelector("fieldset")?.disabled).toBe(true);
  expect(button("Save").getAttribute("aria-disabled")).toBe("true");
  expect(button("Close")).toBeDefined();
  await act(async () => button("Save").click());
  expect(submit).toHaveBeenCalledOnce();
});

it("binds exact nested controls and whole arrays, retaining other paths at form level and retiring edits permanently", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let change: ((name: "name.en" | "name.zh-CN", value: string) => void) | undefined;
  const issues = [
    { path: ["name", "en"], code: "INVALID_VALUE" },
    { path: ["name", "zh-CN"], code: "INVALID_VALUE" },
    { path: ["permissions"], code: "INVALID_VALUE" },
    { path: ["permissions", 0], code: "INVALID_VALUE" },
    { path: ["name", "fr"], code: "INVALID_VALUE" },
    { path: [], code: "INVALID_VALUE" },
  ];
  const Example = NiceModal.create(() => {
    const form = useForm({
      defaultValues: { name: { en: "Editor", "zh-CN": "编辑" }, permissions: ["user.read"] },
    });
    useEffect(() => {
      change = (name, value) => form.setFieldValue(name, value);
    });
    return (
      <FormDialog
        form={form}
        title="Edit role"
        submitLabel="Save"
        onSubmit={async () => {
          throw new TenonRemoteException({ ...TENON_ERRORS.BAD_REQUEST, data: { issues } });
        }}
      >
        {(["name.en", "name.zh-CN", "permissions"] as const).map((name) => (
          <form.Field key={name} name={name}>
            {(field) => (
              <div data-field={name}>
                <span>{String(field.state.value)}</span>
                {field.state.meta.errors.length > 0 && <span data-nested-error>Rejected</span>}
              </div>
            )}
          </form.Field>
        ))}
      </FormDialog>
    );
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <NiceModal.Provider />
      </I18nextProvider>,
    ),
  );
  await act(async () => {
    void NiceModal.show(Example);
  });
  await act(async () => button("Save").click());
  expect(document.querySelectorAll("[data-nested-error]")).toHaveLength(3);
  expect(document.body.textContent).toContain("Check your input and try again.");
  await act(async () => change?.("name.en", "Reviewers"));
  await act(async () => change?.("name.en", "Editor"));
  expect(document.querySelector('[data-field="name.en"] [data-nested-error]')).toBeNull();
  expect(document.querySelector('[data-field="name.zh-CN"] [data-nested-error]')).not.toBeNull();
  await act(async () => change?.("name.zh-CN", "审核"));
  await act(async () => change?.("name.zh-CN", "编辑"));
  expect(document.querySelectorAll("[data-nested-error]")).toHaveLength(1);
  expect(document.querySelector('[data-field="permissions"] [data-nested-error]')).not.toBeNull();
  expect(document.body.textContent).toContain("Check your input and try again.");
});

it("arranges caller footer actions around its own Cancel and submit, keeping their guards", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const submit = vi.fn<
    (value: { name: string }, acknowledge: (value: FormAcknowledgement) => void) => Promise<void>
  >(async (_value, acknowledge) => acknowledge({}));
  let change: ((value: string) => void) | undefined;
  const Example = NiceModal.create(() => {
    const [isFinal, setIsFinal] = useState(false);
    const form = useForm({ defaultValues: { name: "" } });
    useEffect(() => {
      change = (value) => form.setFieldValue("name", value);
    });
    return (
      <FormDialog
        form={form}
        title="Steps"
        submitLabel="Finish"
        onSubmit={submit}
        renderActions={(actions) =>
          isFinal ? (
            actions.submit
          ) : (
            <>
              {actions.cancel}
              <DialogClose render={<button type="button" aria-label="Leave" />}>Leave</DialogClose>
              <button type="button" onClick={() => setIsFinal(true)}>
                Next
              </button>
            </>
          )
        }
      >
        <p>Step body</p>
      </FormDialog>
    );
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <NiceModal.Provider>
          <span />
        </NiceModal.Provider>
      </I18nextProvider>,
    ),
  );
  await act(async () => {
    void NiceModal.show(Example);
  });
  const footer = () =>
    [...document.querySelectorAll('[data-slot="dialog-footer"] button')].map(
      (control) => control.textContent,
    );
  expect(footer()).toStrictEqual(["Cancel", "Leave", "Next"]);
  await act(async () => change?.("draft"));
  await act(async () => button("Leave").click());
  expect(document.querySelector("[role=alertdialog]")).not.toBeNull();
  await act(async () => button("Keep editing").click());
  await act(async () => button("Next").click());
  expect(footer()).toStrictEqual(["Finish"]);
  await act(async () => button("Finish").click());
  expect(submit).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
});
