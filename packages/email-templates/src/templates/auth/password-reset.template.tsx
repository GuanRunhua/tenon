import type { z } from "zod";

import { EmailButton } from "#/components/content/email-button/email-button.tsx";
import { EmailLayout } from "#/components/layout/email-layout/email-layout.tsx";
import { EMAIL_PREVIEW_ASSET_BASE_URL } from "#/constants/email-brand.constants.ts";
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

// Self-service forgot-password email; Better Auth issues the one-hour link.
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
    <EmailLayout
      locale={locale}
      assetBaseUrl={assetBaseUrl}
      subject={copy.subject}
      intro={copy.intro}
      notice={copy.ignore}
    >
      <EmailButton href={url} locale={locale}>
        {copy.action}
      </EmailButton>
    </EmailLayout>
  );
}

AuthPasswordReset.PreviewProps = {
  locale: "zh-CN",
  assetBaseUrl: EMAIL_PREVIEW_ASSET_BASE_URL,
  url: "https://example.com/reset-password?token=preview",
} satisfies Parameters<typeof AuthPasswordReset>[0];
