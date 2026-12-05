import { RiMailLine } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { TenonCopyButton } from "#/components/tenon/tenon-copy-button/tenon-copy-button.tsx";
import { TenonMaskedText } from "#/components/tenon/tenon-masked-text/tenon-masked-text.tsx";
import { formatSignInDetails } from "#/routes/_app/system/users/-utils/sign-in-details.util.ts";

type CredentialSlipProps = {
  email: string;
  password: string;
  emailOutcome?: "welcome-sent" | "sent" | "failed";
};

// Groups of four keep a generated password readable while it is typed elsewhere. An administrator
// can type any password, so grouping counts graphemes and never splits an emoji or a flag.
function groupInFours(value: string) {
  const graphemes = Array.from(new Intl.Segmenter().segment(value), ({ segment }) => segment);
  return graphemes
    .map((grapheme, index) => (index > 0 && index % 4 === 0 ? ` ${grapheme}` : grapheme))
    .join("");
}

// The dialog owns credentials until close and its footer owns closing. Escape and the backdrop close
// it too, so focus starts on Copy; a clipboard failure opens selected text above it for manual
// handoff.
export function CredentialSlip({ email, password, emailOutcome }: CredentialSlipProps) {
  const { t } = useTranslation(["common", "user"]);
  const copyButton = useRef<HTMLButtonElement>(null);
  const [fallbackSlot, setFallbackSlot] = useState<HTMLDivElement | null>(null);
  const url = new URL("/sign-in", window.location.origin).href;
  const text = formatSignInDetails({ url, email, password }, (key) => t(key));
  useEffect(() => {
    copyButton.current?.focus();
  }, []);
  return (
    <>
      <FormMessage tone="info" className="mb-0">
        {t("credentials.notice")}
      </FormMessage>
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)_auto] overflow-hidden rounded-lg border text-sm [&_dd]:m-0 [&_dd]:flex [&_dd]:min-h-12 [&_dd]:items-center [&_dd]:border-t [&_dd]:px-3.5 [&_dt]:flex [&_dt]:items-center [&_dt]:border-t [&_dt]:py-2.5 [&_dt]:pr-1 [&_dt]:pl-3.5 [&_dt]:text-muted-foreground">
        <dt className="border-t-0!">{t("credentials.url")}</dt>
        <dd className="border-t-0! break-all">{url}</dd>
        <dd className="border-t-0!" />
        <dt>{t("credentials.email")}</dt>
        <dd className="break-all">{email}</dd>
        <dd />
        <dt>{t("credentials.password")}</dt>
        {/* The visibility control takes the action column, so the password wraps beside it. */}
        <dd className="col-span-2 pr-1!">
          <TenonMaskedText
            label={t("credentials.passwordName")}
            value={password}
            defaultRevealed
            format={groupInFours}
            className="w-full flex-nowrap font-mono tracking-wide wrap-break-word"
          />
        </dd>
      </dl>
      {emailOutcome && (
        <p className="flex gap-2 text-sm text-muted-foreground">
          <RiMailLine aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {emailOutcome === "welcome-sent"
            ? t("user:welcomeEmail.sent", { email })
            : t(`user:passwordResetEmail.${emailOutcome}`, { email })}
        </p>
      )}
      <div ref={setFallbackSlot} className="empty:hidden" />
      <div className="flex flex-wrap gap-2">
        <TenonCopyButton
          ref={copyButton}
          value={text}
          label={t("credentials.details")}
          variant="default"
          className="h-8"
          fallbackContainer={fallbackSlot}
        >
          {t("credentials.copy")}
        </TenonCopyButton>
      </div>
    </>
  );
}
