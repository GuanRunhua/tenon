import type { ReactNode } from "react";
import { Body, Container, Head, Heading, Hr, Html, Preview, Section, Text } from "react-email";

import { EmailFooter } from "#/components/layout/email-footer/email-footer.tsx";
import { EmailHeader } from "#/components/layout/email-header/email-header.tsx";
import { EMAIL_COLORS } from "#/constants/email-brand.constants.ts";
import type { Locale } from "@tenon/contracts/schemas";

// Owns every style so templates declare only copy and content; the intro doubles as the
// inbox preview text, which otherwise repeats the subject. A template without an action passes
// no children.
export function EmailLayout({
  locale,
  assetBaseUrl,
  subject,
  intro,
  notice,
  children,
}: {
  locale: Locale;
  assetBaseUrl: string;
  subject: string;
  intro: string;
  notice: string;
  children?: ReactNode;
}) {
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{intro}</Preview>
      <Body
        lang={locale}
        style={{
          backgroundColor: EMAIL_COLORS.background,
          color: EMAIL_COLORS.text,
          fontFamily:
            "-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei','Helvetica Neue',Arial,sans-serif",
          margin: 0,
          padding: "40px 16px",
        }}
      >
        <Container style={{ maxWidth: 520 }}>
          <Section
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e4e4e7",
              borderRadius: 16,
              padding: "40px 36px",
            }}
          >
            <EmailHeader assetBaseUrl={assetBaseUrl} />
            <Heading
              style={{
                fontSize: 24,
                lineHeight: "32px",
                fontWeight: 600,
                margin: "32px 0 12px",
              }}
            >
              {subject}
            </Heading>
            <Text
              style={{
                color: "#3f3f46",
                fontSize: 15,
                lineHeight: "24px",
                margin: "0 0 28px",
              }}
            >
              {intro}
            </Text>
            {children}
            <Hr style={{ border: "none", borderTop: "1px solid #ececef", margin: "32px 0 20px" }} />
            <Text
              style={{
                color: EMAIL_COLORS.muted,
                fontSize: 13,
                lineHeight: "20px",
                margin: 0,
              }}
            >
              {notice}
            </Text>
          </Section>
          <EmailFooter locale={locale} />
        </Container>
      </Body>
    </Html>
  );
}
