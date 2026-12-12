import { revalidateLogic } from "@tanstack/react-form";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { useRequestPasswordReset } from "#/lib/apis/auth/request-password-reset.api.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { getSafeReturnPath } from "#/lib/utils/return-path.util.ts";

export const Route = createFileRoute("/_guest/forgot-password")({
  validateSearch: z.object({ redirect: z.string().optional().catch(undefined) }),
  beforeLoad: ({ context: { me }, search }) => {
    if (me?.isPasswordSetupRequired) {
      throw redirect({ to: "/password-setup", search: { redirect: search.redirect } });
    }
    if (me) {
      throw redirect({ href: getSafeReturnPath(search.redirect) });
    }
  },
  component: ForgotPasswordPage,
});

// Presence comes before format, so an empty email asks for a value.
const forgotPasswordFormSchema = z.object({ email: z.string().min(1).pipe(z.email()) });

// Keep reset requests private and retain the entered address after recoverable failures.
function ForgotPasswordPage() {
  const { t } = useTranslation(["auth", "common"]);
  const requestReset = useRequestPasswordReset();
  // Only a precise pointer focuses the email at once: on touch screens the keyboard would cover the page.
  const [isFinePointer] = useState(() => matchMedia("(pointer: fine)").matches);
  const form = useTenonForm({
    defaultValues: { email: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: forgotPasswordFormSchema },
    // The submit stays pending until the request settles; the page's message presents a failure
    // from the mutation.
    onSubmit: async ({ value }) => {
      if (!isUnconfirmedWrite(requestReset.error)) {
        await requestReset.mutateAsync(value);
      }
    },
  });

  return (
    <>
      <DocumentTitle page={t("forgotPassword.title")} />
      <CardHeader>
        <h1 className="page-heading text-2xl font-semibold">{t("forgotPassword.title")}</h1>
        <CardDescription>
          {t(isDemoMode() ? "forgotPassword.demoDescription" : "forgotPassword.description")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* The API answers the same way whether or not the account exists, and so does this page. */}
        <FormMessage tone={requestReset.isError ? "error" : "info"} error={requestReset.error}>
          {requestReset.isSuccess && (
            // A long address moves to its own line whole and breaks only when wider than the card.
            <Trans
              t={t}
              i18nKey="forgotPassword.sent"
              values={{ email: requestReset.variables.email }}
              components={{
                email: <span className="inline-block max-w-full font-medium wrap-anywhere" />,
              }}
            />
          )}
        </FormMessage>
        <TenonForm
          form={form}
          size="xl"
          layout="vertical"
          disabled={requestReset.isPending}
          isPresentedFailure={() => true}
        >
          <FieldGroup>
            <form.Input
              name="email"
              type="email"
              label={t("common:fields.email")}
              required
              autoComplete="username"
              autoFocus={isFinePointer}
              slotProps={{
                control: {
                  autoCapitalize: "none",
                  autoCorrect: "off",
                  spellCheck: false,
                  inputMode: "email",
                  enterKeyHint: "send",
                },
              }}
            />
            <form.Submit disabled={isUnconfirmedWrite(requestReset.error)} className="w-full">
              {t("forgotPassword.submit")}
            </form.Submit>
          </FieldGroup>
        </TenonForm>
        <p className="mt-6 text-center text-sm">
          <Link
            to="/sign-in"
            className="inline-flex items-center font-medium text-tn-brand-solid underline-offset-4 hover:underline pointer-coarse:min-h-11"
          >
            {t("navigation.backToSignIn")}
          </Link>
        </p>
      </CardContent>
    </>
  );
}
