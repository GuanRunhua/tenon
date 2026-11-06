import { Img, Section } from "react-email";

import { EMAIL_LOGO } from "#/constants/email-brand.constants.ts";

// A versioned image keeps already-sent emails independent of later brand changes.
export function EmailHeader({ assetBaseUrl }: { assetBaseUrl: string }) {
  return (
    <Section style={{ paddingBottom: 32 }}>
      <Img
        src={`${assetBaseUrl}${EMAIL_LOGO.path}`}
        width={EMAIL_LOGO.width}
        height={EMAIL_LOGO.height}
        alt={EMAIL_LOGO.alt}
      />
    </Section>
  );
}
