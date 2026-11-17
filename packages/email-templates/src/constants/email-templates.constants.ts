import { emailTemplateVariablesSchemas } from "#/schemas/email-template-variables.schema.ts";
import { emailTemplateData } from "#email-data";

export const emailTemplates = {
  "auth.password-reset": {
    variables: emailTemplateVariablesSchemas["auth.password-reset"],
    ...emailTemplateData["auth.password-reset"],
  },
  "auth.two-factor-code": {
    variables: emailTemplateVariablesSchemas["auth.two-factor-code"],
    ...emailTemplateData["auth.two-factor-code"],
  },
  "user.welcome": {
    variables: emailTemplateVariablesSchemas["user.welcome"],
    ...emailTemplateData["user.welcome"],
  },
  "user.password-reset": {
    variables: emailTemplateVariablesSchemas["user.password-reset"],
    ...emailTemplateData["user.password-reset"],
  },
  "email.test": {
    variables: emailTemplateVariablesSchemas["email.test"],
    ...emailTemplateData["email.test"],
  },
} as const;
