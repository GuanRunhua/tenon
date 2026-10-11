import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useUpdatePreferences } from "#/lib/apis/account/update-preferences.api.ts";
import { createAppearanceEditor } from "#/lib/factories/appearance-editor.factory.ts";
import type { AppearanceOperation } from "#/lib/factories/appearance-editor.factory.ts";
import { isAppearanceChangeCurrent } from "#/lib/instances/appearance.instance.ts";
import { getThemePresetPatch } from "#/lib/utils/appearance-patch.util.ts";
import type { ThemeProfile } from "@tenon/contracts/schemas";

// Preview immediately; account saves and the visual transition have independent acknowledgement paths.
export function useChangeAppearance() {
  const queryClient = useQueryClient();
  const { mutateAsync } = useUpdatePreferences();
  const [previewOperation, setPreviewOperation] = useState<AppearanceOperation>();
  // Query's mutateAsync and the state setter keep their identity, so one editor serves this owner.
  const [editor] = useState(() =>
    createAppearanceEditor({ queryClient, save: mutateAsync, setPreviewOperation }),
  );

  useEffect(() => {
    const unsubscribe = queryClient.getQueryCache().subscribe(editor.handleCacheChange);
    return () => {
      unsubscribe();
      editor.dispose();
    };
  }, [queryClient, editor]);

  return {
    changeAppearance: editor.changeAppearance,
    applyThemePreset: (profile: ThemeProfile) =>
      editor.changeAppearance(getThemePresetPatch(profile), { kind: "fade" }),
    previewChange: editor.previewChange,
    commitPreview: editor.commitPreview,
    isPreviewing: Boolean(previewOperation && isAppearanceChangeCurrent(previewOperation)),
  };
}
