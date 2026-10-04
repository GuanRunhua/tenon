import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { getAccountCacheIdentity, getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { useUpdatePreferences } from "#/lib/apis/account/update-preferences.api.ts";
import {
  beginAppearanceChange,
  confirmAppearanceChange,
  finishAppearanceChange,
  isAppearanceChangeCurrent,
  previewAppearance,
  rejectAppearanceChange,
} from "#/lib/instances/appearance.instance.ts";
import type { AppearanceFailure } from "#/lib/instances/appearance.instance.ts";
import { runThemeTransition } from "#/lib/instances/theme-transition.instance.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import type { UpdatePreferencesInput } from "@tenon/contracts/schemas";
import { TenonCommunicationException } from "@tenon/exceptions";

// Preview immediately; account saves and the visual transition have independent acknowledgement paths.
export function useChangeAppearance() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const mutation = useUpdatePreferences();

  async function changeAppearance(
    patch: UpdatePreferencesInput,
    transition: Parameters<typeof runThemeTransition>[0],
  ) {
    const operation = beginAppearanceChange();
    if (!operation) {
      return;
    }
    const cacheIdentity = getAccountCacheIdentity(queryClient);
    const isCurrent = () =>
      isAppearanceChangeCurrent(operation) &&
      (!operation.canSave ||
        (getAccountCacheIdentity(queryClient) === cacheIdentity &&
          getCachedAccount(queryClient)?.id === operation.accountId));
    // Handle visual rejection immediately, even if the request is still pending.
    const visual = runThemeTransition(transition, () => {
      if (isCurrent()) {
        previewAppearance(operation, patch);
      }
    }).then(
      () => ({ isSuccess: true as const }),
      (error: unknown) => ({ isSuccess: false as const, error }),
    );
    let hasSaved = false;
    try {
      if (operation.canSave) {
        await mutation.mutateAsync(patch);
        if (!isCurrent()) {
          return;
        }
        hasSaved = true;
      }
      const result = await visual;
      // A fast RPC must not change the DOM before the transition captures its old snapshot.
      const confirmed = getCachedAccount(queryClient);
      if (hasSaved && isCurrent() && confirmed) {
        confirmAppearanceChange(operation, confirmed.appearance);
      }
      if (!result.isSuccess) {
        throw result.error;
      }
      if (!isCurrent()) {
        return;
      }
      if (operation.canSave) {
        await router.invalidate();
      }
    } catch (error) {
      // Finish or skip the snapshot before rolling back, so a late callback cannot restore a failed preview.
      await visual;
      if (!isCurrent()) {
        return;
      }
      const confirmed = operation.canSave
        ? (getCachedAccount(queryClient)?.appearance ?? operation.before)
        : operation.before;
      const isCancelled =
        error instanceof TenonCommunicationException && error.reason === "cancelled";
      let failure: AppearanceFailure | undefined;
      if (!isCancelled) {
        let kind: AppearanceFailure["kind"] = "rejected";
        if (hasSaved) {
          kind = "completion";
        } else if (isUnconfirmedWrite(error)) {
          kind = "unconfirmed";
        }
        failure = { kind, error };
      }
      rejectAppearanceChange(operation, confirmed, failure);
    } finally {
      await visual;
      finishAppearanceChange(operation);
    }
  }
  return { changeAppearance };
}
