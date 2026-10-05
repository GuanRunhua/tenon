import { FieldApi, FormApi } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";

import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { getPasswordFormErrors, NEW_PASSWORD_FORM_OPTIONS } from "./new-password-form.constants.ts";

it("clears server feedback on edits, including cross-field changes, without resurrecting it", async () => {
  const form = new FormApi({
    ...NEW_PASSWORD_FORM_OPTIONS,
    defaultValues: { newPassword: "original password", confirmPassword: "original password" },
  });
  const unmount = form.mount();
  const password = new FieldApi({ form, name: "newPassword" });
  const confirmation = new FieldApi({ form, name: "confirmPassword" });
  const unmountPassword = password.mount();
  const unmountConfirmation = confirmation.mount();
  password.setErrorMap({
    onServer: new TenonRemoteException({ ...TENON_ERRORS.PASSWORD_REUSED, requestId: "one" }),
  });
  confirmation.setErrorMap({ onServer: { path: ["confirmPassword"], code: "PASSWORD_MISMATCH" } });
  password.handleChange("short");
  expect(password.state.meta.errorMap.onServer).toBeUndefined();
  expect(confirmation.state.meta.errorMap.onServer).toBeUndefined();
  await form.handleSubmit();
  expect(password.state.meta.errors.length).toBeGreaterThan(0);
  password.handleChange("original password");
  expect(password.state.meta.errorMap.onServer).toBeUndefined();
  password.setErrorMap({
    onServer: { path: ["newPassword"], code: "MIN_LENGTH", params: { min: 20 } },
  });
  confirmation.handleChange("another confirmation");
  expect(password.state.meta.errorMap.onServer).toMatchObject({ code: "MIN_LENGTH" });
  password.handleChange("another password");
  expect(password.state.meta.errorMap.onServer).toBeUndefined();
  unmountPassword();
  unmountConfirmation();
  unmount();
});

it("allows the next valid submission to replace a cleared server result", async () => {
  const errors = [
    new TenonRemoteException({ ...TENON_ERRORS.PASSWORD_REUSED, requestId: "first" }),
    new TenonRemoteException({ ...TENON_ERRORS.PASSWORD_REUSED, requestId: "second" }),
  ];
  expect(errors).toHaveLength(2);
  let submissions = 0;
  const form = new FormApi({
    ...NEW_PASSWORD_FORM_OPTIONS,
    defaultValues: { newPassword: "original password", confirmPassword: "original password" },
    onSubmit: ({ formApi }) => {
      formApi.setFieldMeta("newPassword", (meta) => ({
        ...meta,
        errorMap: { ...meta.errorMap, onServer: errors[submissions] },
      }));
      submissions++;
    },
  });
  const unmount = form.mount();
  const password = new FieldApi({ form, name: "newPassword" });
  const confirmation = new FieldApi({ form, name: "confirmPassword" });
  const unmountPassword = password.mount();
  const unmountConfirmation = confirmation.mount();
  await form.handleSubmit();
  expect(password.state.meta.errorMap.onServer).toBe(errors[0]);
  password.handleChange("another password");
  confirmation.handleChange("another password");
  password.handleChange("original password");
  confirmation.handleChange("original password");
  expect(password.state.meta.errorMap.onServer).toBeUndefined();
  await form.handleSubmit();
  expect(submissions).toBe(2);
  expect(password.state.meta.errorMap.onServer).toBe(errors[1]);
  unmountPassword();
  unmountConfirmation();
  unmount();
});

it("binds known password issues and preserves unbound failures at form level", () => {
  const reused = new TenonRemoteException(TENON_ERRORS.PASSWORD_REUSED);
  expect(getPasswordFormErrors(reused)).toStrictEqual({
    fields: { newPassword: [reused], confirmPassword: [] },
    formError: undefined,
  });
  const issue = { path: ["newPassword"], code: "MIN_LENGTH", params: { min: 12 } };
  const error = new TenonRemoteException({
    ...TENON_ERRORS.BAD_REQUEST,
    data: { issues: [issue] },
    requestId: "validation-id",
  });
  expect(getPasswordFormErrors(error)).toStrictEqual({
    fields: { newPassword: [issue], confirmPassword: [] },
    formError: undefined,
  });
  const paths = [[], ["unknown"], ["newPassword", "nested"]];
  expect(paths).toHaveLength(3);
  for (const path of paths) {
    const unbound = new TenonRemoteException({
      ...TENON_ERRORS.BAD_REQUEST,
      data: { issues: [issue, { path, code: "INVALID_VALUE" }] },
    });
    expect(getPasswordFormErrors(unbound)).toStrictEqual({
      fields: { newPassword: [issue], confirmPassword: [] },
      formError: unbound,
    });
  }
  const local = new TypeError("local failure");
  expect(getPasswordFormErrors(local)).toStrictEqual({
    fields: { newPassword: [], confirmPassword: [] },
    formError: local,
  });
});
