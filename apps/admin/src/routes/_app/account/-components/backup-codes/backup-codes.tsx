import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { DialogFooter } from "#/components/ui/dialog.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";

type BackupCodesProps = { codes: string[]; onDone: () => void };

// Codes live only in this dialog; closing removes their sole presentation owner.
export function BackupCodes({ codes, onDone }: BackupCodesProps) {
  const { t } = useTranslation(["account", "common"]);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "fallback">("idle");
  const fallback = useRef<HTMLTextAreaElement>(null);
  const text = codes.join("\n");
  const copyFeedback = {
    idle: "",
    copied: t("twoFactor.copied"),
    fallback: t("twoFactor.copyFallback"),
  }[copyState];
  async function copyCodes() {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("copied");
    } catch {
      setCopyState("fallback");
      requestAnimationFrame(() => {
        fallback.current?.focus();
        fallback.current?.select();
      });
    }
  }
  function downloadCodes() {
    const url = URL.createObjectURL(new Blob([text + "\n"], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "tenon-backup-codes.txt";
    anchor.click();
    // Let the browser start the download even if the user closes this one-time slip immediately.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="grid gap-5">
      <p className="text-sm text-muted-foreground">{t("twoFactor.saveCodes")}</p>
      <ul className="grid grid-cols-2 gap-2" aria-label={t("twoFactor.backupCodes")}>
        {codes.map((code) => (
          <li
            key={code}
            className="min-w-0 rounded-md bg-muted px-3 py-2 font-mono text-sm break-all"
          >
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => void copyCodes()}>
          {t("twoFactor.copyCodes")}
        </Button>
        <Button type="button" variant="outline" onClick={downloadCodes}>
          {t("twoFactor.downloadCodes")}
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {copyFeedback}
      </p>
      {copyState === "fallback" && (
        <Textarea
          ref={fallback}
          readOnly
          value={text}
          aria-label={t("twoFactor.backupCodes")}
          autoCapitalize="none"
          spellCheck={false}
        />
      )}
      <DialogFooter>
        <Button type="button" onClick={onDone}>
          {t("twoFactor.done")}
        </Button>
      </DialogFooter>
    </div>
  );
}
