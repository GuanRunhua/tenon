import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";
import { DemoSheet } from "#/routes/_app/demo/-components/demo-sheet/demo-sheet.tsx";

import type { OverlayDemoFormConfig } from "../../types/overlay-forms-demo.types.ts";
import { MemberDialog } from "./components/member-dialog/member-dialog.tsx";
import type { Member, SaveResult } from "./types/member.types.ts";

const MEMBER: Member = {
  name: "Avery Chen",
  email: "avery@example.com",
  role: "editor",
  note: "",
};
const SAVE_RESULTS: readonly SaveResult[] = ["success", "fieldError", "unconfirmed"];
const openMemberDialog = createDialogOpener(MemberDialog);

// Scenario 1: a record edited in a Dialog. The page chooses how the simulated save ends and can
// open the record read-only.
export function EditRecordExample({ formConfig }: { formConfig: OverlayDemoFormConfig }) {
  const { t } = useTranslation(["demo"]);
  const [member, setMember] = useState(MEMBER);
  const [saveResult, setSaveResult] = useState<SaveResult>("success");
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);
  // The outcome arrives once the dialog is gone; only an accepted save set a result.
  async function openMember() {
    setSavedName(null);
    const outcome = await openMemberDialog({
      member,
      readOnly: isReadOnly,
      saveResult,
      formConfig,
    });
    if (outcome?.result) {
      setMember(outcome.result);
      setSavedName(outcome.result.name);
    }
  }
  return (
    <DemoBlock
      title={t("formDemo.overlayFields.edit.title")}
      description={t("formDemo.overlayFields.edit.description")}
    >
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{member.name}</p>
          <p className="truncate text-sm text-muted-foreground">
            {t(`formDemo.overlayFields.edit.roles.${member.role}`)} · {member.email}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => void openMember()}>
          {t(isReadOnly ? "formDemo.overlayFields.edit.view" : "formDemo.overlayFields.edit.edit")}
        </Button>
      </div>
      {savedName !== null && (
        <p role="status" className="mt-3 text-sm text-tn-success-fg">
          {t("formDemo.overlayFields.edit.saved", { name: savedName })}
        </p>
      )}
      <div className="mt-4">
        <DemoSheet title={t("formDemo.options")}>
          <DemoSelect
            label={t("formDemo.overlayFields.edit.saveResult")}
            value={saveResult}
            items={SAVE_RESULTS.map((value) => ({
              value,
              label: t(`formDemo.overlayFields.edit.results.${value}`),
            }))}
            onChange={setSaveResult}
          />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isReadOnly} onCheckedChange={(checked) => setIsReadOnly(checked)} />
            {t("formDemo.overlayFields.edit.readOnly")}
          </label>
        </DemoSheet>
      </div>
    </DemoBlock>
  );
}
