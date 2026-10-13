import { expect, it } from "vite-plus/test";

import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { getPasswordFormErrors } from "./password-form-error.util.ts";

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
