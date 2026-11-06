import { Text } from "react-email";
import type { z } from "zod";

import { EmailLayout } from "#/components/layout/email-layout/email-layout.tsx";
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
    <EmailLayout locale={locale} assetBaseUrl={assetBaseUrl} subject={copy.subject}>
      <Text>{copy.intro}</Text>
      <Text>{code}</Text>
      <Text>{copy.ignore}</Text>
    </EmailLayout>
  );
}

AuthTwoFactorCode.PreviewProps = {
  locale: "zh-CN",
  assetBaseUrl: "https://example.com",
  code: "012345",
} satisfies Parameters<typeof AuthTwoFactorCode>[0];
