import type { z } from "zod";

import { EmailLayout } from "#/components/layout/email-layout/email-layout.tsx";
import { EMAIL_PREVIEW_ASSET_BASE_URL } from "#/constants/email-brand.constants.ts";
import type { emailTemplateVariablesSchemas } from "#/schemas/email-template-variables.schema.ts";
import type { Locale } from "@tenon/contracts/schemas";

const en = {
  subject: "Tenon test email",
  intro: "Tenon can send email through its current configuration. No action is needed.",
  notice: (sentAt: string, senderName: string) => `Sent at ${sentAt} by ${senderName}.`,
};
export const emailTestCopy: Record<Locale, typeof en> = {
  en,
  "zh-CN": {
    subject: "Tenon 测试邮件",
    intro: "Tenon 可以通过当前配置发送邮件，您无需任何操作。",
    notice: (sentAt, senderName) => `由 ${senderName} 于 ${sentAt} 发送。`,
  },
};

// A super administrator's check that the configured provider delivers; it carries no link.
export default function EmailTest({
  locale,
  assetBaseUrl,
  sentAt,
  senderName,
}: z.infer<(typeof emailTemplateVariablesSchemas)["email.test"]> & {
  locale: Locale;
  assetBaseUrl: string;
}) {
  const copy = emailTestCopy[locale];
  return (
    <EmailLayout
      locale={locale}
      assetBaseUrl={assetBaseUrl}
      subject={copy.subject}
      intro={copy.intro}
      notice={copy.notice(sentAt, senderName)}
    />
  );
}

EmailTest.PreviewProps = {
  locale: "zh-CN",
  assetBaseUrl: EMAIL_PREVIEW_ASSET_BASE_URL,
  sentAt: "2026-01-01 09:00 UTC",
  senderName: "Tenon",
} satisfies Parameters<typeof EmailTest>[0];
