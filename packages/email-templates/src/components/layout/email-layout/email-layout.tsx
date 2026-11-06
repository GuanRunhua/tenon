import type { ReactNode } from "react";
import { Body, Container, Head, Html, Preview } from "react-email";

import { EmailContent } from "#/components/layout/email-content/email-content.tsx";
import { EmailFooter } from "#/components/layout/email-footer/email-footer.tsx";
import { EmailHeader } from "#/components/layout/email-header/email-header.tsx";
import type { Locale } from "@tenon/contracts/schemas";

export function EmailLayout({
  locale,
  assetBaseUrl,
  subject,
  children,
}: {
  locale: Locale;
  assetBaseUrl: string;
  subject: string;
  children: ReactNode;
}) {
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{subject}</Preview>
      <Body
        lang={locale}
        style={{
          backgroundColor: "#f5f5f5",
          color: "#171717",
          fontFamily: "Arial, sans-serif",
          fontSize: 16,
          lineHeight: "24px",
          margin: 0,
          padding: "40px 16px",
        }}
      >
        <Container style={{ backgroundColor: "#ffffff", maxWidth: 560, padding: 32 }}>
          <EmailHeader assetBaseUrl={assetBaseUrl} />
          <EmailContent title={subject}>{children}</EmailContent>
          <EmailFooter locale={locale} />
        </Container>
      </Body>
    </Html>
  );
}
