import type { ReactNode } from "react";
import { Button, Text } from "react-email";

import { EMAIL_COLORS } from "#/constants/email-brand.constants.ts";
import type { Locale } from "@tenon/contracts/schemas";

const COPY: Record<Locale, string> = {
  en: "Button not working? Paste this link into your browser:",
  "zh-CN": "按钮无法打开？请复制以下链接到浏览器：",
};

// Some clients block styled buttons, so a plain link follows; plain text skips it because
// the button line already carries the URL.
export function EmailButton({
  href,
  locale,
  children,
}: {
  href: string;
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <>
      <Button
        href={href}
        style={{
          backgroundColor: "#245fd4",
          color: "#ffffff",
          fontSize: 15,
          fontWeight: 600,
          padding: "12px 24px",
          borderRadius: 10,
          textDecoration: "none",
        }}
      >
        {children}
      </Button>
      <Text
        data-skip-in-text="true"
        style={{
          color: EMAIL_COLORS.muted,
          fontSize: 13,
          lineHeight: "20px",
          margin: "24px 0 0",
        }}
      >
        {COPY[locale]}
        <br />
        <a href={href} style={{ color: "#245fd4", wordBreak: "break-all" }}>
          {href}
        </a>
      </Text>
    </>
  );
}
