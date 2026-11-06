import type { ReactNode } from "react";
import { Heading, Section } from "react-email";

export function EmailContent({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Section>
      <Heading style={{ fontSize: 24, fontWeight: 600, lineHeight: "32px", margin: "0 0 24px" }}>
        {title}
      </Heading>
      {children}
    </Section>
  );
}
