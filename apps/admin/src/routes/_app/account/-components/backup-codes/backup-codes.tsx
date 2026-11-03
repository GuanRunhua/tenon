import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonCopyButton } from "#/components/tenon/tenon-copy-button/tenon-copy-button.tsx";
import { Button } from "#/components/ui/button.tsx";

type BackupCodesProps = { codes: string[] };

// Codes live only in this dialog; closing removes their sole presentation owner, and its footer owns
// closing. Escape and the backdrop close it too, so focus starts on Copy. A clipboard failure opens
// the selected codes below the actions for manual copying.
export function BackupCodes({ codes }: BackupCodesProps) {
  const { t } = useTranslation(["account", "common"]);
  const copyButton = useRef<HTMLButtonElement>(null);
  const [fallbackSlot, setFallbackSlot] = useState<HTMLDivElement | null>(null);
  const text = codes.join("\n");
  useEffect(() => {
    copyButton.current?.focus();
  }, []);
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
        <TenonCopyButton
          ref={copyButton}
          value={text}
          label={t("twoFactor.backupCodes")}
          variant="default"
          className="h-10 pointer-coarse:h-11"
          fallbackContainer={fallbackSlot}
        >
          {t("twoFactor.copyCodes")}
        </TenonCopyButton>
        <Button
          type="button"
          variant="outline"
          className="h-10 pointer-coarse:h-11"
          onClick={downloadCodes}
        >
          {t("twoFactor.downloadCodes")}
        </Button>
      </div>
      <div ref={setFallbackSlot} className="empty:hidden" />
    </div>
  );
}
