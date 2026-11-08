import type { z } from "zod";

import { EmailButton } from "#/components/content/email-button/email-button.tsx";
import { EmailLayout } from "#/components/layout/email-layout/email-layout.tsx";
import { EMAIL_PREVIEW_ASSET_BASE_URL } from "#/constants/email-brand.constants.ts";
import type { emailTemplateVariablesSchemas } from "#/schemas/email-template-variables.schema.ts";
import type { Locale } from "@tenon/contracts/schemas";

const en = {
  subject: "Your Tenon sign-in methods were reset",
  intro: "Your administrator reset your sign-in methods. Choose a new password for your account.",
  action: "Set a new password",
  ignore:
    "This link expires in 24 hours. If you were not expecting this email, contact your administrator.",
};
export const userPasswordResetCopy: Record<Locale, typeof en> = {
  en,
  "zh-CN": {
    subject: "您的 Tenon 登录方式已重设",
    intro: "管理员已重设您的登录方式。请为账户设置新密码。",
    action: "设置新密码",
    ignore: "此链接将在 24 小时后过期。如果您不应收到此邮件，请联系管理员。",
  },
};

// Sent when an administrator resets someone's sign-in methods; Tenon issues the 24-hour link.
export default function UserPasswordReset({
  locale,
  assetBaseUrl,
  url,
}: z.infer<(typeof emailTemplateVariablesSchemas)["user.password-reset"]> & {
  locale: Locale;
  assetBaseUrl: string;
}) {
  const copy = userPasswordResetCopy[locale];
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

UserPasswordReset.PreviewProps = {
  locale: "zh-CN",
  assetBaseUrl: EMAIL_PREVIEW_ASSET_BASE_URL,
  url: "https://example.com/reset-password?token=preview",
} satisfies Parameters<typeof UserPasswordReset>[0];
