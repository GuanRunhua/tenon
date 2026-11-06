import { Button, Text } from "react-email";
import type { z } from "zod";

import { EmailLayout } from "#/components/layout/email-layout/email-layout.tsx";
import type { emailTemplateVariablesSchemas } from "#/schemas/email-template-variables.schema.ts";
import type { Locale } from "@tenon/contracts/schemas";

const en = {
  subject: "Reset your password",
  intro: "Choose a new password for your Tenon account.",
  action: "Reset password",
  ignore: "This link expires in one hour. If you did not request it, you can ignore this email.",
};
export const authPasswordResetCopy: Record<Locale, typeof en> = {
  en,
  "zh-CN": {
    subject: "重置密码",
    intro: "为您的 Tenon 账户设置新密码。",
    action: "重置密码",
    ignore: "此链接将在一小时后过期。如果您未请求重置密码，请忽略此邮件。",
  },
};

export default function AuthPasswordReset({
  locale,
  assetBaseUrl,
  url,
}: z.infer<(typeof emailTemplateVariablesSchemas)["auth.password-reset"]> & {
  locale: Locale;
  assetBaseUrl: string;
}) {
  const copy = authPasswordResetCopy[locale];
  return (
    <EmailLayout locale={locale} assetBaseUrl={assetBaseUrl} subject={copy.subject}>
      <Text>{copy.intro}</Text>
      <Button href={url}>{copy.action}</Button>
      <Text>{copy.ignore}</Text>
    </EmailLayout>
  );
}

AuthPasswordReset.PreviewProps = {
  locale: "zh-CN",
  assetBaseUrl: "https://example.com",
  url: "https://example.com/reset-password?token=preview",
} satisfies Parameters<typeof AuthPasswordReset>[0];
