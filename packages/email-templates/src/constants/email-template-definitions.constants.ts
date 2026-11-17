import { emailTemplateVariablesSchemas } from "#/schemas/email-template-variables.schema.ts";
import AuthPasswordReset, {
  authPasswordResetCopy,
} from "#/templates/auth/password-reset.template.tsx";
import AuthTwoFactorCode, {
  authTwoFactorCodeCopy,
} from "#/templates/auth/two-factor-code.template.tsx";
import EmailTest, { emailTestCopy } from "#/templates/email/test.template.tsx";
import UserPasswordReset, {
  userPasswordResetCopy,
} from "#/templates/user/password-reset.template.tsx";
import UserWelcome, { userWelcomeCopy } from "#/templates/user/welcome.template.tsx";

export const emailTemplateDefinitions = {
  "auth.password-reset": {
    component: AuthPasswordReset,
    variables: emailTemplateVariablesSchemas["auth.password-reset"],
    copy: authPasswordResetCopy,
  },
  "auth.two-factor-code": {
    component: AuthTwoFactorCode,
    variables: emailTemplateVariablesSchemas["auth.two-factor-code"],
    copy: authTwoFactorCodeCopy,
  },
  "user.welcome": {
    component: UserWelcome,
    variables: emailTemplateVariablesSchemas["user.welcome"],
    copy: userWelcomeCopy,
  },
  "user.password-reset": {
    component: UserPasswordReset,
    variables: emailTemplateVariablesSchemas["user.password-reset"],
    copy: userPasswordResetCopy,
  },
  "email.test": {
    component: EmailTest,
    variables: emailTemplateVariablesSchemas["email.test"],
    copy: emailTestCopy,
  },
} as const;
