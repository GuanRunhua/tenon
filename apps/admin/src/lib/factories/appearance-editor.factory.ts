import type { QueryClient } from "@tanstack/react-query";
import type { SetStateAction } from "react";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { APPEARANCE_COMMIT_DELAY } from "#/lib/constants/appearance.constants.ts";
import {
  beginAppearanceChange,
  confirmAppearanceChange,
  finishAppearanceChange,
  getAppearanceSnapshot,
  isAppearanceChangeCurrent,
  previewAppearance,
  rejectAppearanceChange,
} from "#/lib/instances/appearance.instance.ts";
import type { AppearanceFailure } from "#/lib/instances/appearance.instance.ts";
import { runThemeTransition } from "#/lib/instances/theme-transition.instance.ts";
import { applyAppearancePatch, mergeAppearancePatches } from "#/lib/utils/appearance-patch.util.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { readDemoPreferences, writeDemoPreferences } from "#/lib/utils/demo-preferences.util.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import type { UpdatePreferencesInput } from "@tenon/contracts/schemas";
import { TenonCommunicationException } from "@tenon/exceptions";

export type AppearanceOperation = NonNullable<ReturnType<typeof beginAppearanceChange>>;
type PreviewChange = {
  operation: AppearanceOperation;
  dirty: UpdatePreferencesInput | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
  saving: Promise<void> | undefined;
  hasCommit: boolean;
};
type AppearanceEditorOptions = {
  queryClient: QueryClient;
  // The account preference mutation: its acknowledgement replaces the cached account.
  save: (patch: UpdatePreferencesInput) => Promise<unknown>;
  // Publishes the continuous operation for rendering; only the editor changes it.
  setPreviewOperation: (update: SetStateAction<AppearanceOperation | undefined>) => void;
};

// Cancellation is quiet; a failure after acknowledgement must never invite the write again.
function toAppearanceFailure(error: unknown, hasSaved: boolean): AppearanceFailure | undefined {
  if (error instanceof TenonCommunicationException && error.reason === "cancelled") {
    return undefined;
  }
  if (hasSaved) {
    return { kind: "completion", error };
  }
  return { kind: isUnconfirmedWrite(error) ? "unconfirmed" : "rejected", error };
}

// A Demo visitor's choices before sign-in join the browser record that the signed-in account reads.
function rememberGuestChange(patch: UpdatePreferencesInput) {
  if (isDemoMode()) {
    const saved = readDemoPreferences()?.preferences ?? getAppearanceSnapshot().preferences;
    writeDemoPreferences({ preferences: applyAppearancePatch(saved, patch) });
  }
}

// The latest input has moved into a request; input after this point waits for the next commit.
function clearCommittedInput(candidate: PreviewChange) {
  candidate.dirty = undefined;
  candidate.hasCommit = false;
}

// Previews immediately; account saves and the visual transition have independent acknowledgement
// paths. One editor serves one owner, which forwards cache changes and disposes it on unmount.
export function createAppearanceEditor({
  queryClient,
  save,
  setPreviewOperation,
}: AppearanceEditorOptions) {
  let previewState: PreviewChange | undefined;

  // Only an account transition, including a session end, revokes the operation before it finishes.
  function isPreviewCurrent(candidate: PreviewChange) {
    return isAppearanceChangeCurrent(candidate.operation);
  }

  function releasePreview(candidate: PreviewChange) {
    clearTimeout(candidate.timer);
    if (previewState === candidate) {
      previewState = undefined;
    }
    setPreviewOperation((current) => (current === candidate.operation ? undefined : current));
  }

  // Timer, release and close all flush the same latest patch; only one request can be in flight.
  function commit(): Promise<void> {
    const candidate = previewState;
    if (!candidate) {
      return Promise.resolve();
    }
    clearTimeout(candidate.timer);
    candidate.timer = undefined;
    candidate.hasCommit = true;
    if (candidate.saving) {
      return candidate.saving;
    }
    if (!isPreviewCurrent(candidate)) {
      releasePreview(candidate);
      return Promise.resolve();
    }
    candidate.saving = savePreview(candidate);
    return candidate.saving;
  }

  // Acknowledgement and newer input are published together, so a slow response never flashes an old value.
  async function savePreview(candidate: PreviewChange) {
    let hasSaved = false;
    try {
      while (isPreviewCurrent(candidate) && candidate.dirty && candidate.hasCommit) {
        const patch = candidate.dirty;
        clearCommittedInput(candidate);
        if (candidate.operation.canSave) {
          hasSaved = false;
          await save(patch);
          if (!isPreviewCurrent(candidate)) {
            return;
          }
          hasSaved = true;
          const confirmed = getCachedAccount(queryClient)?.preferences;
          // Input that arrived while the request was in flight stays on screen with the response.
          const pending = candidate.dirty;
          if (confirmed) {
            confirmAppearanceChange(
              candidate.operation,
              applyAppearancePatch(confirmed, pending ?? {}),
            );
          }
        } else {
          rememberGuestChange(patch);
        }
      }
    } catch (error) {
      if (isPreviewCurrent(candidate)) {
        rejectAppearanceChange(
          candidate.operation,
          getCachedAccount(queryClient)?.preferences ?? candidate.operation.before,
          toAppearanceFailure(error, hasSaved),
        );
      }
      candidate.dirty = undefined;
    } finally {
      candidate.saving = undefined;
      // Input newer than the last commit keeps the operation; its idle timer commits it later.
      if (!isPreviewCurrent(candidate) || !candidate.dirty) {
        releasePreview(candidate);
        finishAppearanceChange(candidate.operation);
      }
    }
  }

  // Inputs preview synchronously and replace the trailing intent rather than queueing every drag frame.
  function preview(patch: UpdatePreferencesInput) {
    const before = getAppearanceSnapshot().preferences;
    const next = applyAppearancePatch(before, patch);
    if (JSON.stringify(next) === JSON.stringify(before)) {
      return;
    }
    let candidate = previewState;
    if (!candidate || !isPreviewCurrent(candidate)) {
      clearTimeout(candidate?.timer);
      const operation = beginAppearanceChange();
      if (!operation) {
        return;
      }
      candidate = {
        operation,
        dirty: undefined,
        timer: undefined,
        saving: undefined,
        hasCommit: false,
      };
      previewState = candidate;
      setPreviewOperation(operation);
    }
    candidate.dirty = mergeAppearancePatches(candidate.dirty, patch);
    previewAppearance(candidate.operation, patch);
    candidate.hasCommit = false;
    clearTimeout(candidate.timer);
    candidate.timer = setTimeout(() => void commit(), APPEARANCE_COMMIT_DELAY);
  }

  // An account transition revokes the operation synchronously; stop its delayed intent too.
  function handleCacheChange() {
    if (previewState && !isPreviewCurrent(previewState)) {
      releasePreview(previewState);
    }
  }

  // Unmounting the owner commits like closing the panel: a save in flight still receives its
  // acknowledgement or recovery lock, and legal pending input is saved instead of discarded.
  function dispose() {
    if (!previewState) {
      return;
    }
    if (isPreviewCurrent(previewState)) {
      void commit();
    } else {
      releasePreview(previewState);
    }
  }

  async function update(
    patch: UpdatePreferencesInput,
    transition: Parameters<typeof runThemeTransition>[0],
  ): Promise<boolean> {
    const operation = beginAppearanceChange();
    if (!operation) {
      return false;
    }
    const isCurrent = () => isAppearanceChangeCurrent(operation);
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
    let didAcknowledge = false;
    try {
      if (operation.canSave) {
        await save(patch);
        if (!isCurrent()) {
          return false;
        }
        hasSaved = true;
      }
      const result = await visual;
      // A fast RPC must not change the DOM before the transition captures its old snapshot.
      const confirmed = getCachedAccount(queryClient);
      if (hasSaved && isCurrent() && confirmed) {
        confirmAppearanceChange(operation, confirmed.preferences);
      }
      if (!result.isSuccess) {
        throw result.error;
      }
      if (!operation.canSave && isCurrent()) {
        rememberGuestChange(patch);
      }
    } catch (error) {
      // Finish or skip the snapshot before rolling back, so a late callback cannot restore a failed preview.
      await visual;
      if (!isCurrent()) {
        return false;
      }
      const confirmed = operation.canSave
        ? (getCachedAccount(queryClient)?.preferences ?? operation.before)
        : operation.before;
      rejectAppearanceChange(operation, confirmed, toAppearanceFailure(error, hasSaved));
    } finally {
      await visual;
      didAcknowledge = hasSaved && isCurrent();
      finishAppearanceChange(operation);
    }
    return didAcknowledge;
  }

  return { update, preview, commit, handleCacheChange, dispose };
}
