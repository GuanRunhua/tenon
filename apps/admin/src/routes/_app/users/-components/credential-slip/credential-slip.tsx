import { RiEyeLine, RiEyeOffLine, RiFileCopyLine, RiCheckLine, RiMailLine } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { Button } from "#/components/ui/button.tsx";
import { getSignInDetails } from "#/routes/_app/users/-utils/sign-in-details.util.ts";

type CredentialSlipProps = {
  email: string;
  password: string;
  sendSetupEmail: boolean;
  onClose: () => void;
};
// The dialog owns credentials until close; clipboard failures reveal selected text for manual handoff.
export function CredentialSlip({ email, password, sendSetupEmail, onClose }: CredentialSlipProps) {
  const { t } = useTranslation(["common", "user"]);
  const [isVisible, setIsVisible] = useState(true);
  const [isCopied, setIsCopied] = useState(false);
  const [hasFallback, setHasFallback] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const isMounted = useRef(true);
  const url = new URL("/sign-in", window.location.origin).href;
  const text = getSignInDetails({ url, email, password }, (key) => t(key));
  useEffect(() => {
    isMounted.current = true;
    copyButton.current?.focus();
    return () => {
      isMounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (hasFallback) {
      textarea.current?.focus();
      textarea.current?.select();
    }
  }, [hasFallback, text]);
  useEffect(() => {
    if (!isCopied) {
      return;
    }
    const timer = setTimeout(() => setIsCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [isCopied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      if (isMounted.current) {
        setIsCopied(true);
      }
    } catch {
      if (isMounted.current) {
        setHasFallback(true);
        textarea.current?.focus();
        textarea.current?.select();
      }
    }
  }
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
        <dd>
          <span className="font-mono text-[15px] tracking-wide break-words">
            {isVisible ? password.match(/.{1,4}/g)?.join(" ") : "••••••••••••••••"}
          </span>
        </dd>
        <dd className="px-1!">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
            aria-label={t(isVisible ? "fields.hidePassword" : "fields.showPassword")}
            aria-pressed={isVisible}
            onClick={() => setIsVisible(!isVisible)}
          >
            {isVisible ? <RiEyeOffLine aria-hidden="true" /> : <RiEyeLine aria-hidden="true" />}
          </Button>
        </dd>
      </dl>
      {sendSetupEmail && (
        <p className="flex gap-2 text-sm text-muted-foreground">
          <RiMailLine aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t("user:setupEmail.sent", { email })}
        </p>
      )}
      {hasFallback && (
        <div className="grid gap-2">
          <output className="block text-sm text-muted-foreground">
            {t("credentials.fallback")}
          </output>
          <textarea
            ref={textarea}
            readOnly
            value={text}
            aria-label={t("credentials.copy")}
            className="min-h-26 w-full rounded-lg border border-ring bg-transparent p-3 font-mono text-sm"
          />
        </div>
      )}
      <div className="-mx-5 -mb-5 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 px-5 py-4 sm:-mx-6 sm:-mb-6 sm:flex-row sm:justify-end sm:px-6">
        <Button
          type="button"
          variant="outline"
          className="h-10 pointer-coarse:h-11"
          onClick={onClose}
        >
          {t("actions.done")}
        </Button>
        <Button
          ref={copyButton}
          type="button"
          className="h-10 pointer-coarse:h-11"
          onClick={() => void copy()}
        >
          {isCopied ? <RiCheckLine aria-hidden="true" /> : <RiFileCopyLine aria-hidden="true" />}
          {t(isCopied ? "actions.copied" : "credentials.copy")}
        </Button>
      </div>
    </>
  );
}
