import { Text } from "react-email";

import type { Locale } from "@tenon/contracts/schemas";

const COPY: Record<Locale, string> = {
  en: "This is an automated message from Tenon. Please do not reply.",
  "zh-CN": "此邮件由 Tenon 自动发送，请勿直接回复。",
};

// States that the message is automated, since nobody reads replies to the sender address.
export function EmailFooter({ locale }: { locale: Locale }) {
  return (
    <Text
      style={{
        color: "#a1a1aa",
        fontSize: 12,
        lineHeight: "18px",
        textAlign: "center",
        margin: "24px 0 0",
      }}
    >
      {COPY[locale]}
      <br />© Tenon
    </Text>
  );
}
