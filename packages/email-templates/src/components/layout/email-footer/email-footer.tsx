import { Hr, Section, Text } from "react-email";

import type { Locale } from "@tenon/contracts/schemas";

const COPY: Record<Locale, string> = { en: "Sent by Tenon.", "zh-CN": "由 Tenon 发送。" };

export function EmailFooter({ locale }: { locale: Locale }) {
  return (
    <Section style={{ marginTop: 32 }}>
      <Hr style={{ borderColor: "#e5e5e5" }} />
      <Text style={{ color: "#737373", fontSize: 12, lineHeight: "20px" }}>{COPY[locale]}</Text>
    </Section>
  );
}
