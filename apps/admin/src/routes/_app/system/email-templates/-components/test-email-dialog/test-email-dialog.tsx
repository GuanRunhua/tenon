import { revalidateLogic } from "@tanstack/react-form";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useSendTestEmail } from "#/lib/apis/email/send-test-email.api.ts";
import { TOAST_LONG_TIMEOUT } from "#/lib/constants/toast.constants.ts";
import { DemoReadOnlyError } from "#/lib/utils/demo-mode.util.ts";
import { EMAIL_LOCALE_LABELS } from "#/routes/_app/system/-constants/email-options.constants.ts";
import { localeSchema } from "@tenon/contracts";
import type { EmailProviderKind } from "@tenon/contracts";
import { sendTestEmailInputSchema } from "@tenon/contracts/schemas";

type TestEmailDialogProps = { provider: EmailProviderKind };

const appRoute = getRouteApi("/_app");

// A super administrator's test email to any address, by default their own, in the interface
// language. Success closes with a toast that does not wait for delivery; a failure stays here with
// a way to the delivery log, which shows the provider's error code. That link searches the
// recipient the failed send named, even after the field changes.
export function TestEmailDialog({ provider }: TestEmailDialogProps) {
  const { t, i18n } = useTranslation(["email", "common"]);
  const email = appRoute.useRouteContext({ select: (context) => context.me.email });
  const navigate = useNavigate();
  const send = useSendTestEmail();
  const [attemptedRecipient, setAttemptedRecipient] = useState(email);
  const form = useTenonDialogForm({
    defaultValues: { recipient: email, locale: localeSchema.parse(i18n.language) },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: sendTestEmailInputSchema },
    onSubmit: async ({ value, idempotencyKey }) => {
      setAttemptedRecipient(value.recipient);
      await send.mutateAsync(value, idempotencyKey);
      const id = toast.add({
        type: "success",
        timeout: TOAST_LONG_TIMEOUT,
        title: t(
          provider === "log"
            ? "templatePages.testEmail.logged"
            : "templatePages.testEmail.submitted",
        ),
        description: t(
          provider === "log"
            ? "templatePages.testEmail.loggedDescription"
            : "templatePages.testEmail.submittedDescription",
        ),
        actionProps: {
          children: t("templatePages.testEmail.viewRecord"),
          onClick: () => {
            toast.close(id);
            void navigate({ to: "/system/logs/email-delivery", search: { q: value.recipient } });
          },
        },
      });
    },
  });
  return (
    <TenonDialogForm
      form={form}
      title={t("templatePages.testEmail.title")}
      description={t("templatePages.testEmail.description")}
      submitLabel={t("templatePages.testEmail.submit")}
      // After a failure the link sits at the footer's start; phones stack it above the actions.
      renderActions={({ cancel, submit }) => (
        <>
          {send.isError && !(send.error instanceof DemoReadOnlyError) && (
            <Button
              variant="link"
              nativeButton={false}
              className="order-last w-full sm:order-0 sm:mr-auto sm:w-auto"
              render={<Link to="/system/logs/email-delivery" search={{ q: attemptedRecipient }} />}
            >
              {t("templatePages.testEmail.viewInLog")}
            </Button>
          )}
          {cancel}
          {submit}
        </>
      )}
    >
      <form.Input
        name="recipient"
        type="email"
        label={t("templatePages.testEmail.recipient")}
        description={t("templatePages.testEmail.recipientHint")}
        required
        autoComplete="email"
      />
      <form.RadioGroup
        name="locale"
        label={t("templatePages.testEmail.locale")}
        optionStyle="segment"
        options={localeSchema.options.map((locale) => ({
          value: locale,
          label: t(EMAIL_LOCALE_LABELS[locale]),
        }))}
      />
    </TenonDialogForm>
  );
}
