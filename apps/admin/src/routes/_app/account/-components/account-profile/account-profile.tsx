import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import {
  usePageGuardIsSealed,
  usePageGuardOwner,
  usePageGuardScope,
} from "#/hooks/use-page-guard.ts";
import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { useUpdateProfile } from "#/lib/apis/account/update-profile.api.ts";
import type { PageGuardOwner } from "#/lib/types/page-guard.types.ts";
import { getFieldErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { updateProfileInputSchema } from "@tenon/contracts/schemas";

// The mounted form owns its draft; presentation and preference replies never reinitialize it.
export function AccountProfile({ isCompact }: { isCompact: boolean }) {
  const { t } = useTranslation(["account", "common"]);
  const { account } = useCurrentAccount();
  const queryClient = useQueryClient();
  const scope = usePageGuardScope();
  const isSealed = usePageGuardIsSealed();
  const update = useUpdateProfile();
  const [isUnconfirmed, setIsUnconfirmed] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const revision = useRef(0);
  const interactionRevision = useRef(0);
  const [session] = useState(() => ({}));
  const form = useTenonForm({
    defaultValues: { name: account?.name ?? "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: updateProfileInputSchema },
    listeners: {
      onChange: () => {
        setIsSaved(false);
      },
    },
    onSubmit: async ({ value }) => {
      // The account hook's cache update and list refresh never reject an acknowledged write, so
      // a rejection is the write's own failure: shared feedback shows it, and an unconfirmed
      // result also locks resubmission.
      const acknowledged = await update.mutateAsync(value).catch((failure: unknown) => {
        setIsUnconfirmed(isUnconfirmedWrite(failure));
        throw failure;
      });
      // The acknowledged account is already cached. The saved state comes first, and the draft
      // reset retires this attempt, so nothing after the acknowledgement reaches write feedback
      // or writes again.
      setIsSaved(true);
      feedback.reset({ name: acknowledged.name });
    },
  });
  const feedback = useTenonFormFeedback(form);
  const isDirty = useSelector(form.store, (state) => state.isDirty);
  const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  useLayoutEffect(() => {
    let previous = form.state.values;
    const subscription = form.store.subscribe((state) => {
      if (state.values !== previous) {
        previous = state.values;
        revision.current++;
      }
    });
    return () => subscription.unsubscribe();
  }, [form]);
  const { reset } = feedback;
  const profileName = useRef(t("sections.profile"));
  useLayoutEffect(() => {
    profileName.current = t("sections.profile");
  }, [t]);
  // Compact changes affect departure eligibility; locale preparation changes only the label.
  const owner = useMemo<PageGuardOwner>(
    () => ({
      get name() {
        return profileName.current;
      },
      read: () => {
        // A session end removes the account before its page load and retires dirty protection.
        const isActive = getCachedAccount(queryClient) !== undefined;
        return {
          session,
          revision: revision.current,
          interactionRevision: interactionRevision.current,
          isDirty: isActive && form.state.isDirty,
          isPending: isActive && form.state.isSubmitting,
        };
      },
      affects: (target) => {
        if (target.kind !== "navigation") {
          return true;
        }
        const { current, next } = target;
        if (next.pathname !== current.pathname) {
          return true;
        }
        const currentSection =
          current.routeId === "/_app/account/" ? current.search.section : undefined;
        const nextSection = next.routeId === "/_app/account/" ? next.search.section : undefined;
        return (
          (nextSection ?? "profile") !== "profile" ||
          (isCompact && currentSection === "profile" && nextSection === undefined)
        );
      },
      discard: () => reset({ name: getCachedAccount(queryClient)?.name ?? "" }),
    }),
    [form, isCompact, queryClient, reset, session],
  );
  usePageGuardOwner(owner);
  const currentName = account?.name;
  useEffect(() => {
    if (currentName !== undefined && !form.state.isDirty && !form.state.isSubmitting) {
      form.reset({ name: currentName });
    }
  }, [currentName, form]);
  return (
    <>
      <h2 className="text-lg font-semibold">{t("sections.profile")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("profile.description")}</p>
      <FormPresentation profile={{ layout: "vertical" }} className="mt-6">
        <form
          noValidate
          onInputCapture={(event) => {
            if (scope.isSealed() || form.state.isSubmitting) {
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            interactionRevision.current++;
          }}
          onSubmitCapture={(event) => {
            if (scope.isSealed() || form.state.isSubmitting || isUnconfirmed) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          onSubmit={(event) => {
            event.preventDefault();
            // An unconfirmed write stays locked, keeping its feedback and reload recovery.
            if (!scope.isSealed() && !form.state.isSubmitting && !isUnconfirmed) {
              void feedback.submit();
            }
          }}
        >
          <fieldset
            disabled={isSubmitting || isSealed}
            className="grid items-start gap-5 sm:grid-cols-2"
          >
            <form.Field name="name">
              {(field) => {
                const errors = feedback.getFieldErrors(field);
                return (
                  <FormField
                    label={t("common:fields.name")}
                    required
                    invalid={errors.length > 0}
                    error={getFieldErrorMessage(errors, t)}
                  >
                    <Input
                      required
                      name="name"
                      autoComplete="name"
                      value={field.state.value}
                      onChange={(event) => {
                        if (!scope.isSealed() && !form.state.isSubmitting) {
                          field.handleChange(event.target.value);
                        }
                      }}
                      onBlur={field.handleBlur}
                    />
                  </FormField>
                );
              }}
            </form.Field>
            <FormField label={t("common:fields.email")} required={false}>
              <Input
                name="email"
                autoComplete="email"
                value={account?.email ?? ""}
                readOnly
                aria-describedby="account-email-note"
                className="bg-muted/40"
              />
              <p id="account-email-note" className="mt-2 text-xs text-muted-foreground">
                {t("profile.emailDescription")}
              </p>
            </FormField>
          </fieldset>
          <FormMessage tone="error" error={feedback.formErrors[0]} />
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-5">
            <p className="text-sm text-muted-foreground">
              {t("profile.lastSignIn")}:{" "}
              <TenonValue
                value={account?.lastSignInAt}
                valueType={{ type: "dateTime", relative: true }}
                empty={t("profile.never")}
              />
            </p>
            <div className="flex items-center gap-3">
              {isSaved && (
                <span role="status" className="text-sm text-muted-foreground">
                  {t("profile.saved")}
                </span>
              )}
              <Button
                type="submit"
                disabled={isSubmitting || isSealed || isUnconfirmed || !isDirty}
              >
                {t("common:actions.save")}
              </Button>
            </div>
          </div>
        </form>
      </FormPresentation>
    </>
  );
}
