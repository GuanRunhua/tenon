import { Button, Text } from "react-email";
import type { z } from "zod";

import { EmailLayout } from "#/components/layout/email-layout/email-layout.tsx";
import type { emailTemplateVariablesSchemas } from "#/schemas/email-template-variables.schema.ts";
import type { Locale } from "@tenon/contracts/schemas";

const en = {
  subject: "Welcome to Tenon",
  intro: "Your Tenon account is ready. Choose your password to get started.",
  action: "Set your password",
  ignore:
    "This link expires in 72 hours. If you were not expecting this email, contact your administrator.",
};
export const userWelcomeCopy: Record<Locale, typeof en> = {
  en,
  "zh-CN": {
    subject: "欢迎使用 Tenon",
    intro: "您的 Tenon 账户已创建。请设置密码以开始使用。",
    action: "设置密码",
    ignore: "此链接将在 72 小时后过期。如果您不应收到此邮件，请联系管理员。",
  },
};

export default function UserWelcome({
  locale,
  assetBaseUrl,
  url,
}: z.infer<(typeof emailTemplateVariablesSchemas)["user.welcome"]> & {
  locale: Locale;
  assetBaseUrl: string;
}) {
  const copy = userWelcomeCopy[locale];
  return (
    <EmailLayout locale={locale} assetBaseUrl={assetBaseUrl} subject={copy.subject}>
      <Text>{copy.intro}</Text>
      <Button href={url}>{copy.action}</Button>
      <Text>{copy.ignore}</Text>
    </EmailLayout>
  );
}

UserWelcome.PreviewProps = {
  locale: "zh-CN",
  assetBaseUrl: "https://example.com",
  url: "https://example.com/reset-password?token=preview",
} satisfies Parameters<typeof UserWelcome>[0];
