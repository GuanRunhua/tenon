import type {
  EnumLabel,
  EnumOptions,
} from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import type { EmailTemplateKey, Locale } from "@tenon/contracts";

// The delivery log, the template pages and the operation log name templates and languages alike.
export const EMAIL_TEMPLATE_OPTIONS = {
  "auth.password-reset": { label: "email:templates.auth.password-reset" },
  "auth.two-factor-code": { label: "email:templates.auth.two-factor-code" },
  "user.welcome": { label: "email:templates.user.welcome" },
  "user.password-reset": { label: "email:templates.user.password-reset" },
  "email.test": { label: "email:templates.email.test" },
} as const satisfies EnumOptions<EmailTemplateKey>;

// The language an email was written in, named as the language menu names it.
export const EMAIL_LOCALE_LABELS = {
  en: "common:language.english",
  "zh-CN": "common:language.chinese",
} as const satisfies Record<Locale, EnumLabel>;
