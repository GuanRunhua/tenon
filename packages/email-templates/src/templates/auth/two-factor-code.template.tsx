import type { z } from "zod";

import { EmailCode } from "#/components/content/email-code/email-code.tsx";
import { EmailLayout } from "#/components/layout/email-layout/email-layout.tsx";
import { EMAIL_PREVIEW_ASSET_BASE_URL } from "#/constants/email-brand.constants.ts";
import type { emailTemplateVariablesSchemas } from "#/schemas/email-template-variables.schema.ts";
import type { Locale } from "@tenon/contracts/schemas";

const en = {
  subject: "Your Tenon verification code",
  intro: "Enter this code to continue:",
  ignore:
    "This code expires in three minutes. If you did not request it, you can ignore this email.",
};
export const authTwoFactorCodeCopy: Record<Locale, typeof en> = {
  en,
  "zh-CN": {
    subject: "您的 Tenon 验证码",
    intro: "请输入此验证码以继续：",
    ignore: "此验证码将在三分钟后过期。如果您未请求验证码，请忽略此邮件。",
  },
};

// Email second factor at sign-in; the code expires after three minutes.
export default function AuthTwoFactorCode({
  locale,
  assetBaseUrl,
  code,
}: z.infer<(typeof emailTemplateVariablesSchemas)["auth.two-factor-code"]> & {
  locale: Locale;
  assetBaseUrl: string;
}) {
  const copy = authTwoFactorCodeCopy[locale];
  return (
    <EmailLayout
      locale={locale}
      assetBaseUrl={assetBaseUrl}
      subject={copy.subject}
      intro={copy.intro}
      notice={copy.ignore}
    >
      <EmailCode>{code}</EmailCode>
    </EmailLayout>
  );
}

AuthTwoFactorCode.PreviewProps = {
  locale: "zh-CN",
  assetBaseUrl: EMAIL_PREVIEW_ASSET_BASE_URL,
  code: "012345",
} satisfies Parameters<typeof AuthTwoFactorCode>[0];
