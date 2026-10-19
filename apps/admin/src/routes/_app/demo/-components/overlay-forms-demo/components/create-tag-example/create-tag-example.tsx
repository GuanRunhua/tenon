import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

import type { OverlayDemoFormConfig } from "../../types/overlay-forms-demo.types.ts";
import { TagDialog } from "./components/tag-dialog/tag-dialog.tsx";

type Tag = { id: string; name: string };
const TAGS: Tag[] = [
  { id: "urgent", name: "Urgent" },
  { id: "finance", name: "Finance" },
];
const openTagDialog = createDialogOpener(TagDialog);

// Scenario 3: create and continue. Each save adds its tag here while the dialog may stay open.
export function CreateTagExample({ formConfig }: { formConfig: OverlayDemoFormConfig }) {
  const { t } = useTranslation(["demo"]);
  const [tags, setTags] = useState(TAGS);
  return (
    <DemoBlock
      title={t("formDemo.overlayFields.tags.title")}
      description={t("formDemo.overlayFields.tags.description")}
    >
      <div className="flex flex-wrap items-center gap-2">
        {tags.map((tag) => (
          <Badge key={tag.id} variant="secondary">
            {tag.name}
          </Badge>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        className="mt-4"
        onClick={() =>
          void openTagDialog({
            formConfig,
            onCreate: (name) =>
              setTags((previous) => [...previous, { id: crypto.randomUUID(), name }]),
          })
        }
      >
        {t("formDemo.overlayFields.tags.open")}
      </Button>
    </DemoBlock>
  );
}
