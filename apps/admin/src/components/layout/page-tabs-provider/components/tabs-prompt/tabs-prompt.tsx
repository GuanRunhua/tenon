import type { TFunction } from "i18next";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { usePageTabs } from "#/hooks/use-page-tabs.ts";
import type { TabsPrompt as TabsPromptRequest } from "#/lib/types/tabs.types.ts";

// A closing prompt names the tab, or counts the tabs and names those with unsaved input; sign-out
// counts them; a background tab's Refresh uses the shared discard copy.
function getPromptCopy(prompt: TabsPromptRequest, t: TFunction<["common"]>, language: string) {
  switch (prompt.kind) {
    case "close": {
      const list = new Intl.ListFormat(language, { type: "conjunction" });
      if (prompt.count === 1) {
        return {
          title: t("tabs.closeDraft.titleOne", { title: list.format(prompt.titles) }),
          description: t("tabs.closeDraft.descriptionOne"),
          cancel: t("actions.cancel"),
          confirm: t("tabs.closeDraft.confirm"),
        };
      }
      const titles = list.format(
        prompt.titles.map((title) => t("tabs.closeDraft.quoted", { title })),
      );
      return {
        title: t("tabs.closeDraft.titleMany", { count: prompt.count }),
        description: t("tabs.closeDraft.descriptionMany", { count: prompt.titles.length, titles }),
        cancel: t("actions.cancel"),
        confirm: t("tabs.closeDraft.confirm"),
      };
    }
    case "signOut":
      return {
        title: t("signOutDraft.title"),
        description: t("signOutDraft.description", { count: prompt.count }),
        cancel: t("actions.cancel"),
        confirm: t("signOutDraft.confirm"),
      };
    case "discard":
      return {
        title: t("discard.title"),
        description: t("discard.description"),
        cancel: t("actions.keepEditing"),
        confirm: t("actions.discard"),
      };
  }
}

// The tab store's own confirmations beside the page guard's prompt, with the same layout and
// destructive tone. Cancel takes focus before the modal hides its opener, as the shared prompt's
// Keep editing does, and dismissing the dialog answers Cancel.
export function TabsPrompt() {
  const { t, i18n } = useTranslation(["common"]);
  const prompt = usePageTabs((state) => state.prompt);
  const answerPrompt = usePageTabs((state) => state.answerPrompt);
  const cancel = useRef<HTMLButtonElement>(null);
  const enterOnCancel = useCallback((element: HTMLDivElement | null) => {
    if (element) {
      cancel.current?.focus({ preventScroll: true });
    }
  }, []);
  // The answered prompt's copy stays while the dialog plays its exit.
  const [shown, setShown] = useState(prompt);
  if (prompt !== undefined && prompt !== shown) {
    setShown(prompt);
  }
  const copy = shown && getPromptCopy(shown, t, i18n.language);
  return (
    <AlertDialog
      open={prompt !== undefined}
      onOpenChange={(open) => {
        if (!open) {
          answerPrompt(false);
        }
      }}
    >
      <AlertDialogContent render={<div ref={enterOnCancel} tabIndex={-1} />} initialFocus={cancel}>
        <AlertDialogHeader>
          <AlertDialogTitle>{copy?.title}</AlertDialogTitle>
          <AlertDialogDescription>{copy?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" ref={cancel} onClick={() => answerPrompt(false)}>
            {copy?.cancel}
          </Button>
          <Button variant="destructive" onClick={() => answerPrompt(true)}>
            {copy?.confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
