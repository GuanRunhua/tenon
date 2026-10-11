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

it("binds only exact nonempty string paths, retaining root, unknown and numeric issues", () => {
  const english = { path: ["name", "en"], code: "MIN_LENGTH", params: { min: 1 } };
  const chinese = { path: ["name", "zh-CN"], code: "MAX_LENGTH", params: { max: 64 } };
  const permissions = { path: ["permissions"], code: "INVALID_VALUE" };
  const error = new TenonRemoteException({
    ...TENON_ERRORS.BAD_REQUEST,
    data: {
      issues: [
        english,
        chinese,
        permissions,
        { path: [], code: "INVALID_VALUE" },
        { path: ["name"], code: "INVALID_VALUE" },
        { path: ["permissions", 0], code: "INVALID_VALUE" },
        { path: ["name", "fr"], code: "INVALID_VALUE" },
        { path: ["name", ""], code: "INVALID_VALUE" },
      ],
    },
  });
  expect(getFormErrors(error, { "name.en": [], "name.zh-CN": [], permissions: [] })).toStrictEqual({
    fields: { "name.en": [english], "name.zh-CN": [chinese], permissions: [permissions] },
    formError: error,
  });
  const known = new TenonRemoteException({
    ...TENON_ERRORS.BAD_REQUEST,
    data: { issues: [english, chinese] },
  });
  expect(getFormErrors(known, { "name.en": [], "name.zh-CN": [] }).formError).toBeUndefined();
});
