import { Text } from "react-email";

import { EMAIL_COLORS } from "#/constants/email-brand.constants.ts";

// Large monospace digits with wide spacing keep a typed or copied code free of misreadings.
export function EmailCode({ children }: { children: string }) {
  return (
    <Text
      style={{
        backgroundColor: EMAIL_COLORS.background,
        color: EMAIL_COLORS.text,
        borderRadius: 12,
        padding: "20px 20px 20px 28px",
        textAlign: "center",
        fontFamily: "ui-monospace,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace",
        fontSize: 32,
        lineHeight: "40px",
        fontWeight: 600,
        letterSpacing: 8,
        margin: 0,
      }}
    >
      {children}
    </Text>
  );
}
