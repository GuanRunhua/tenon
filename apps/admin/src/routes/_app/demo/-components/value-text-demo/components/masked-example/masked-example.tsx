import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonCopyButton } from "#/components/tenon/tenon-copy-button/tenon-copy-button.tsx";
import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { TenonMaskedText } from "#/components/tenon/tenon-masked-text/tenon-masked-text.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

type SignInRecord = { url: string; email: string; password: string };
type ContactRecord = { name: string; mobile: string; maskedMobile: string };

const SIGN_IN: SignInRecord = {
  url: "https://admin.example.test/sign-in",
  email: "lin.mei@example.test",
  password: "Q7mz4KpR2xWb9TcN",
};
const CONTACT: ContactRecord = {
  name: "Lin Mei",
  mobile: "13812345678",
  // The server's masked form, while the full number stays on the server until revealed.
  maskedMobile: "138****5678",
};
// Long enough to see the inline loading state.
const REVEAL_DELAY_MS = 900;

// Groups of four keep a generated password readable while it is typed elsewhere.
function groupInFours(value: string) {
  return value.match(/.{1,4}/g)?.join(" ") ?? value;
}

// Local reveal of a value already on the page, and a caller's reveal function that loads it.
export function MaskedExample() {
  const { t } = useTranslation(["demo", "common"]);
  const [isRevealFailing, setIsRevealFailing] = useState(false);
  const [fallbackSlot, setFallbackSlot] = useState<HTMLDivElement | null>(null);
  // A simulated round trip for the full number; the failure setting applies when it starts.
  function revealMobile() {
    return new Promise<string>((resolve, reject) => {
      window.setTimeout(() => {
        if (isRevealFailing) {
          reject(new Error("Simulated reveal failure"));
        } else {
          resolve(CONTACT.mobile);
        }
      }, REVEAL_DELAY_MS);
    });
  }
  const signInItems: TenonDescriptionsItem<SignInRecord>[] = [
    { key: "url", label: t("common:credentials.url") },
    { key: "email", label: t("common:credentials.email") },
    {
      key: "password",
      label: t("common:credentials.password"),
      // The one-time slip starts revealed, as the credential slip does.
      render: ({ password }) => (
        <TenonMaskedText
          label={t("common:credentials.passwordName")}
          value={password}
          defaultRevealed
          format={groupInFours}
          className="font-mono tracking-wide"
        />
      ),
    },
  ];
  const contactItems: TenonDescriptionsItem<ContactRecord>[] = [
    { key: "name", label: t("displayDemo.fields.name") },
    {
      key: "mobile",
      label: t("displayDemo.valueText.mobileOnPage"),
      render: ({ mobile }) => (
        <TenonMaskedText
          label={t("displayDemo.valueText.mobileName")}
          value={mobile}
          mask={{ head: 3, tail: 4 }}
          className="tabular-nums"
        />
      ),
    },
    {
      key: "maskedMobile",
      label: t("displayDemo.valueText.mobileFetched"),
      // Changing the failure setting remounts it, dropping a number loaded earlier.
      render: ({ maskedMobile }) => (
        <TenonMaskedText
          key={String(isRevealFailing)}
          label={t("displayDemo.valueText.mobileName")}
          mask={maskedMobile}
          reveal={revealMobile}
          className="tabular-nums"
        />
      ),
    },
  ];
  const signInDetails = [
    `${t("common:credentials.urlPrefix")}${SIGN_IN.url}`,
    `${t("common:credentials.emailPrefix")}${SIGN_IN.email}`,
    `${t("common:credentials.passwordPrefix")}${SIGN_IN.password}`,
  ].join("\n");
  return (
    <DemoBlock
      title={t("displayDemo.valueText.maskedTitle")}
      description={t("displayDemo.valueText.maskedDescription")}
      tools={
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={isRevealFailing} onCheckedChange={setIsRevealFailing} />
          {t("displayDemo.valueText.simulateRevealFailure")}
        </label>
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-3">
          <h3 className="text-xs font-medium text-muted-foreground">
            {t("displayDemo.valueText.localReveal")}
          </h3>
          <TenonDescriptions data={SIGN_IN} items={signInItems} />
          <div>
            <TenonCopyButton
              value={signInDetails}
              label={t("common:credentials.details")}
              variant="default"
              fallbackContainer={fallbackSlot}
            >
              {t("common:credentials.copy")}
            </TenonCopyButton>
          </div>
          <div ref={setFallbackSlot} className="empty:hidden" />
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <h3 className="text-xs font-medium text-muted-foreground">
            {t("displayDemo.valueText.fetchedReveal")}
          </h3>
          <TenonDescriptions data={CONTACT} items={contactItems} />
        </div>
      </div>
    </DemoBlock>
  );
}
