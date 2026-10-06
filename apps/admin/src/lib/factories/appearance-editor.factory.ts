import type { QueryClient } from "@tanstack/react-query";
import type { SetStateAction } from "react";

import { getAccountCacheIdentity, getCachedAccount } from "#/lib/apis/account/me.api.ts";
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
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { appearanceSchema } from "@tenon/contracts/schemas";
import type { UpdatePreferencesInput } from "@tenon/contracts/schemas";
import { TenonCommunicationException } from "@tenon/exceptions";

export type AppearanceOperation = NonNullable<ReturnType<typeof beginAppearanceChange>>;
type PreviewChange = {
  operation: AppearanceOperation;
  cacheIdentity: object | undefined;
  dirty: UpdatePreferencesInput | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
  saving: Promise<void> | undefined;
  hasCommit: boolean;
};
type AppearanceEditorOptions = {
  queryClient: QueryClient;
  // The account preference mutation: it owns the session guard and replaces the cached account.
  save: (patch: UpdatePreferencesInput) => Promise<unknown>;
  // Publishes the continuous operation for rendering; only the editor changes it.
  setPreviewOperation: (update: SetStateAction<AppearanceOperation | undefined>) => void;
};

export type AppearanceEditor = ReturnType<typeof createAppearanceEditor>;

// An operation belongs to the cache object it started with, even across same-account logins.
function isOwnerCurrent(
  queryClient: QueryClient,
  operation: AppearanceOperation,
  cacheIdentity: object | undefined,
) {
  return (
    isAppearanceChangeCurrent(operation) &&
    (!operation.canSave ||
      (getAccountCacheIdentity(queryClient) === cacheIdentity &&
        getCachedAccount(queryClient)?.id === operation.accountId))
  );
}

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
  let preview: PreviewChange | undefined;

  function isPreviewCurrent(candidate: PreviewChange) {
    return isOwnerCurrent(queryClient, candidate.operation, candidate.cacheIdentity);
  }

  function releasePreview(candidate: PreviewChange) {
    clearTimeout(candidate.timer);
    if (preview === candidate) {
      preview = undefined;
    }
    setPreviewOperation((current) => (current === candidate.operation ? undefined : current));
  }

  // Timer, release and close all flush the same latest patch; only one request can be in flight.
  function commitPreview(): Promise<void> {
    const candidate = preview;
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
          const confirmed = getCachedAccount(queryClient)?.appearance;
          // Input that arrived while the request was in flight stays on screen with the response.
          const pending = candidate.dirty;
          if (confirmed) {
            confirmAppearanceChange(
              candidate.operation,
              appearanceSchema.parse({
                ...confirmed,
                ...pending,
                layout: { ...confirmed.layout, ...pending?.layout },
              }),
            );
          }
        }
      }
    } catch (error) {
      if (isPreviewCurrent(candidate)) {
        rejectAppearanceChange(
          candidate.operation,
          getCachedAccount(queryClient)?.appearance ?? candidate.operation.before,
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
  function previewChange(patch: UpdatePreferencesInput) {
    const before = getAppearanceSnapshot().appearance;
    const next = appearanceSchema.parse({
      ...before,
      ...patch,
      layout: { ...before.layout, ...patch.layout },
    });
    if (JSON.stringify(next) === JSON.stringify(before)) {
      return;
    }
    let candidate = preview;
    if (!candidate || !isPreviewCurrent(candidate)) {
      clearTimeout(candidate?.timer);
      const operation = beginAppearanceChange();
      if (!operation) {
        return;
      }
      candidate = {
        operation,
        cacheIdentity: getAccountCacheIdentity(queryClient),
        dirty: undefined,
        timer: undefined,
        saving: undefined,
        hasCommit: false,
      };
      preview = candidate;
      setPreviewOperation(operation);
    }
    candidate.dirty = {
      ...candidate.dirty,
      ...patch,
      layout: { ...candidate.dirty?.layout, ...patch.layout },
    };
    // Omit an empty layout: the public patch contract rejects meaningless fields.
    if (Object.keys(candidate.dirty.layout ?? {}).length === 0) {
      delete candidate.dirty.layout;
    }
    previewAppearance(candidate.operation, patch);
    candidate.hasCommit = false;
    clearTimeout(candidate.timer);
    candidate.timer = setTimeout(() => void commitPreview(), APPEARANCE_COMMIT_DELAY);
  }

  // Authentication removal invalidates the operation synchronously; stop its delayed intent too.
  function handleCacheChange() {
    if (preview && !isPreviewCurrent(preview)) {
      releasePreview(preview);
    }
  }

  // Unmounting the owner commits like closing the panel: a save in flight still receives its
  // acknowledgement or recovery lock, and legal pending input is saved instead of discarded.
  function dispose() {
    if (!preview) {
      return;
    }
    if (isPreviewCurrent(preview)) {
      void commitPreview();
    } else {
      releasePreview(preview);
    }
  }

  async function changeAppearance(
    patch: UpdatePreferencesInput,
    transition: Parameters<typeof runThemeTransition>[0],
  ) {
    const operation = beginAppearanceChange();
    if (!operation) {
      return;
    }
    const cacheIdentity = getAccountCacheIdentity(queryClient);
    const isCurrent = () => isOwnerCurrent(queryClient, operation, cacheIdentity);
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
        await save(patch);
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
    } catch (error) {
      // Finish or skip the snapshot before rolling back, so a late callback cannot restore a failed preview.
      await visual;
      if (!isCurrent()) {
        return;
      }
      const confirmed = operation.canSave
        ? (getCachedAccount(queryClient)?.appearance ?? operation.before)
        : operation.before;
      rejectAppearanceChange(operation, confirmed, toAppearanceFailure(error, hasSaved));
    } finally {
      await visual;
      finishAppearanceChange(operation);
    }
  }

  return { changeAppearance, previewChange, commitPreview, handleCacheChange, dispose };
}
