import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import {
  getErrorCodeMessageKey,
  getErrorMessage,
  getErrorMessageKey,
  getFieldErrorMessage,
  isUnconfirmedWrite,
} from "./error-message.util.ts";

it("keeps unconfirmed email outcomes retryable while retiring terminal and cancelled outcomes", () => {
  expect(isUnconfirmedWrite(new TenonCommunicationException("network"))).toBe(true);
  expect(isUnconfirmedWrite(new TenonRemoteException(TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED))).toBe(
    true,
  );
  expect(isUnconfirmedWrite(new TenonCommunicationException("cancelled"))).toBe(false);
  expect(
    isUnconfirmedWrite(
      new TenonRemoteException({
        ...TENON_ERRORS.EMAIL_DELIVERY_FAILED,
        data: { kind: "quota" },
      }),
    ),
  ).toBe(false);
});

const USER_ERROR_CASES = [
  {
    definition: TENON_ERRORS.USER_PROTECTED,
    english: TENON_ERRORS.USER_PROTECTED.message,
    chinese: "此用户受保护，无法修改。",
  },
  {
    definition: TENON_ERRORS.USER_STATE_CONFLICT,
    english: TENON_ERRORS.USER_STATE_CONFLICT.message,
    chinese: "用户当前状态不允许此操作。",
  },
  {
    definition: TENON_ERRORS.EMAIL_TAKEN,
    english: TENON_ERRORS.EMAIL_TAKEN.message,
    chinese: "此邮箱已被使用。",
  },
  {
    definition: TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER,
    english: TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.message,
    chinese: "此邮箱属于已删除的用户，可恢复该用户。",
  },
  {
    definition: TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE,
    english: "Email delivery is unavailable.",
    chinese: "当前无法发送邮件。",
  },
];

it.each(USER_ERROR_CASES)("translates $definition.code in English", ({ definition, english }) => {
  const error = new TenonRemoteException({ ...definition, data: undefined });
  const i18n = createI18n();
  expect(getErrorMessage(error, i18n.t)).toBe(english);
});

it.each(USER_ERROR_CASES)(
  "translates $definition.code in Simplified Chinese",
  async ({ definition, chinese }) => {
    const error = new TenonRemoteException({ ...definition, data: undefined });
    const i18n = createI18n();
    await i18n.changeLanguage("zh-CN");
    expect(getErrorMessage(error, i18n.t)).toBe(chinese);
  },
);

it.each([
  {
    kind: "transient",
    english: "The email could not be sent; try again later.",
    chinese: "邮件未能发送，请稍后重试。",
  },
  {
    kind: "rate-limited",
    english: "Too many emails are being sent; try again later.",
    chinese: "发送过于频繁，请稍后重试。",
  },
  {
    kind: "quota",
    english:
      "Email was not sent because the sending quota is used up; ask an operator to restore sending.",
    chinese: "邮件未发送，发送额度已用完，请联系运维人员恢复发送。",
  },
  {
    kind: "rejected",
    english:
      "The email provider refused this message, often because the sender domain is not verified or the recipient address is invalid; ask an operator to check it.",
    chinese: "邮件服务拒绝了这封邮件，常见原因是发件域名未验证或收件地址无效，请联系运维人员检查。",
  },
] as const)(
  "translates email delivery failure $kind in both languages",
  async ({ kind, english, chinese }) => {
    const error = new TenonRemoteException({
      ...TENON_ERRORS.EMAIL_DELIVERY_FAILED,
      data: { kind },
    });
    const i18n = createI18n();
    const key = getErrorMessageKey(error);
    expect(key).toBe(`common:errors.emailDelivery.${kind}`);
    expect(getErrorMessage(error, i18n.t, "write")).toBe(english);
    await i18n.changeLanguage("zh-CN");
    expect(getErrorMessage(error, i18n.t, "write")).toBe(chinese);
  },
);

it("keeps generic copy for email failures without delivery metadata and code-only history", () => {
  const error = new TenonRemoteException({
    ...TENON_ERRORS.EMAIL_DELIVERY_FAILED,
    data: undefined,
  });
  expect(getErrorMessageKey(error)).toBe("common:errors.generic");
  expect(getErrorCodeMessageKey(TENON_ERRORS.EMAIL_DELIVERY_FAILED.code)).toBe(
    "common:errors.generic",
  );
});

it("translates registered identity in the active language and never uses remote message text", async () => {
  const error = new TenonRemoteException({
    ...TENON_ERRORS.INVALID_EMAIL_OR_PASSWORD,
    requestId: "one",
  });
  const i18n = createI18n();
  const key = getErrorMessageKey(error);
  if (!key) {
    throw new Error("Expected error copy");
  }
  expect(i18n.t(key)).toBe("Incorrect email or password.");
  await i18n.changeLanguage("zh-CN");
  expect(i18n.t(key)).toBe("邮箱或密码不正确。");
  expect(getErrorMessageKey({ code: "FUTURE", message: "private" })).toBe("common:errors.generic");
  expect(getErrorMessageKey(new TypeError("render failed"))).toBe("common:errors.generic");
  expect(getErrorMessageKey(new TenonCommunicationException("cancelled"))).toBeUndefined();
  expect(getErrorMessageKey(new TenonCommunicationException("network"), "write")).toBe(
    "common:errors.writeUnconfirmed",
  );
});

it("translates a stored error code through the registry and falls back for unknown codes", async () => {
  const i18n = createI18n();
  const known = getErrorCodeMessageKey(TENON_ERRORS.EMAIL_TAKEN.code);
  expect(known).toBe(
    getErrorMessageKey(new TenonRemoteException({ ...TENON_ERRORS.EMAIL_TAKEN, data: undefined })),
  );
  expect(i18n.t(known)).toBe(TENON_ERRORS.EMAIL_TAKEN.message);
  await i18n.changeLanguage("zh-CN");
  expect(i18n.t(known)).toBe("此邮箱已被使用。");
  for (const code of ["FUTURE_CODE", "toString", "__proto__", ""]) {
    expect(getErrorCodeMessageKey(code)).toBe("common:errors.generic");
  }
});

it("asks for a missing value and names an invalid email in the active language", async () => {
  const i18n = createI18n();
  const schema = z.object({ email: z.string().min(1).pipe(z.email()) });
  const issuesFor = (email: string) => schema.safeParse({ email }).error?.issues ?? [];
  expect(getFieldErrorMessage(issuesFor(""), i18n.t)).toBe("This field is required.");
  expect(getFieldErrorMessage(issuesFor("not-an-email"), i18n.t)).toBe(
    "Enter a valid email address.",
  );
  await i18n.changeLanguage("zh-CN");
  expect(getFieldErrorMessage(issuesFor(""), i18n.t)).toBe("此项为必填项。");
  expect(getFieldErrorMessage(issuesFor("not-an-email"), i18n.t)).toBe("请输入有效的邮箱地址。");
});

it("uses actual validation parameters and explicit rules rather than validator messages", () => {
  const i18n = createI18n();
  expect(
    getFieldErrorMessage(
      [
        {
          code: "too_small",
          origin: "string",
          minimum: 12,
          path: ["newPassword"],
          message: "private",
        },
      ],
      i18n.t,
    ),
  ).toBe("Use at least 12 characters.");
  expect(
    getFieldErrorMessage(
      [
        {
          code: "custom",
          params: { rule: "PASSWORD_MISMATCH" },
          path: ["confirmPassword"],
          message: "private",
        },
      ],
      i18n.t,
    ),
  ).toBe("The passwords don't match.");
  expect(
    getFieldErrorMessage([{ path: [], code: "FUTURE_RULE", message: "private" }], i18n.t),
  ).toBe("Check this field.");
  expect(
    getFieldErrorMessage(
      [{ path: [], code: "MIN_VALUE", params: { min: 5, inclusive: false } }],
      i18n.t,
    ),
  ).toBe("Enter a value greater than 5.");
  expect(
    getFieldErrorMessage(
      [{ path: [], code: "MAX_VALUE", params: { max: 9, inclusive: false } }],
      i18n.t,
    ),
  ).toBe("Enter a value less than 9.");
});

it("renders the fixed validated retry delay without guessing a countdown", () => {
  const i18n = createI18n();
  const delayed = new TenonRemoteException({
    ...TENON_ERRORS.TOO_MANY_REQUESTS,
    data: { retryAfterSeconds: 17 },
  });
  expect(getErrorMessage(delayed, i18n.t)).toBe("Too many attempts. Try again in 17 seconds.");
  const withoutDelay = new TenonRemoteException({
    ...TENON_ERRORS.TOO_MANY_REQUESTS,
    data: undefined,
  });
  expect(getErrorMessage(withoutDelay, i18n.t)).toBe("Too many attempts. Try again later.");
});

it("provides both languages for all role errors and the read-dependency rule", async () => {
  const cases = [
    [TENON_ERRORS.ROLE_KEY_TAKEN, "此角色标识已被使用。"],
    [TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE, "此角色标识属于已删除的角色，可恢复该角色。"],
    [TENON_ERRORS.ROLE_NAME_TAKEN, "此角色名称已被使用。"],
    [TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE, "此角色名称属于已删除的角色，可恢复该角色。"],
    [TENON_ERRORS.ROLE_STATE_CONFLICT, "角色当前状态不允许此操作。"],
  ] as const;
  expect(cases).toHaveLength(5);
  const i18n = createI18n();
  for (const [definition] of cases) {
    const error = new TenonRemoteException({
      code: definition.code,
      codeNumber: definition.codeNumber,
      kind: definition.kind,
      message: definition.message,
    });
    expect(getErrorMessage(error, i18n.t)).toBe(definition.message);
  }
  const issue = {
    path: ["permissions"],
    code: "PERMISSION_READ_REQUIRED",
    params: { permission: "user.read" },
  };
  expect(getFieldErrorMessage([issue], i18n.t)).toBe(
    "Write permissions require the module's read permission.",
  );
  await i18n.changeLanguage("zh-CN");
  for (const [definition, chinese] of cases) {
    expect(
      getErrorMessage(
        new TenonRemoteException({
          code: definition.code,
          codeNumber: definition.codeNumber,
          kind: definition.kind,
          message: definition.message,
        }),
        i18n.t,
      ),
    ).toBe(chinese);
  }
  expect(getFieldErrorMessage([issue], i18n.t)).toBe("写入权限必须同时包含所属模块的查看权限。");
});

it("translates native wrong-current-password identity in both languages", async () => {
  const error = new TenonRemoteException({ ...TENON_ERRORS.INVALID_PASSWORD });
  const i18n = createI18n();
  expect(getErrorMessage(error, i18n.t)).toBe("The current password is incorrect.");
  await i18n.changeLanguage("zh-CN");
  expect(getErrorMessage(error, i18n.t)).toBe("当前密码不正确。");
});
