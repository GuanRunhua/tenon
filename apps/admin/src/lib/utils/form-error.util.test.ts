import { expect, it } from "vite-plus/test";

import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { getFormErrors } from "./form-error.util.ts";

it("binds module fields and semantic email conflicts without hiding unknown server paths", () => {
  const conflict = new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
  expect(getFormErrors(conflict, { name: [], email: [] }, { EMAIL_TAKEN: "email" })).toStrictEqual({
    fields: { name: [], email: [conflict] },
    formError: undefined,
  });
  const issue = { path: ["name"], code: "MIN_LENGTH", params: { min: 1 } };
  const error = new TenonRemoteException({
    ...TENON_ERRORS.BAD_REQUEST,
    data: { issues: [issue, { path: ["unknown"], code: "INVALID_VALUE" }] },
  });
  expect(getFormErrors(error, { name: [], email: [] })).toStrictEqual({
    fields: { name: [issue], email: [] },
    formError: error,
  });
});
