import { RiMailLine } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { TenonCopyButton } from "#/components/tenon/tenon-copy-button/tenon-copy-button.tsx";
import { TenonMaskedText } from "#/components/tenon/tenon-masked-text/tenon-masked-text.tsx";
import { Button } from "#/components/ui/button.tsx";
import { getSignInDetails } from "#/routes/_app/users/-utils/sign-in-details.util.ts";

type CredentialSlipProps = {
  email: string;
  password: string;
  sendSetupEmail: boolean;
  onClose: () => void;
};

// Groups of four keep a generated password readable while it is typed elsewhere.
function groupInFours(value: string) {
  return value.match(/.{1,4}/g)?.join(" ") ?? value;
}

// The dialog owns credentials until close; a clipboard failure opens selected text above the actions
// for manual handoff.
export function CredentialSlip({ email, password, sendSetupEmail, onClose }: CredentialSlipProps) {
  const { t } = useTranslation(["common", "user"]);
  const copyButton = useRef<HTMLButtonElement>(null);
  const [fallbackSlot, setFallbackSlot] = useState<HTMLDivElement | null>(null);
  const url = new URL("/sign-in", window.location.origin).href;
  const text = getSignInDetails({ url, email, password }, (key) => t(key));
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
            className="w-full flex-nowrap font-mono tracking-wide break-words"
          />
        </dd>
      </dl>
      {sendSetupEmail && (
        <p className="flex gap-2 text-sm text-muted-foreground">
          <RiMailLine aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t("user:setupEmail.sent", { email })}
        </p>
      )}
      <div ref={setFallbackSlot} className="empty:hidden" />
      <div className="-mx-5 -mb-5 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 px-5 py-4 sm:-mx-6 sm:-mb-6 sm:flex-row sm:justify-end sm:px-6">
        <Button
          type="button"
          variant="outline"
          className="h-10 pointer-coarse:h-11"
          onClick={onClose}
        >
          {t("actions.done")}
        </Button>
        <TenonCopyButton
          ref={copyButton}
          value={text}
          label={t("credentials.details")}
          variant="default"
          className="h-10 pointer-coarse:h-11"
          fallbackContainer={fallbackSlot}
        >
          {t("credentials.copy")}
        </TenonCopyButton>
      </div>
    </>
  );
}
