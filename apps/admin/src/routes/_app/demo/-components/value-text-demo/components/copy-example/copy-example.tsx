import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonCopyButton } from "#/components/tenon/tenon-copy-button/tenon-copy-button.tsx";
import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

type RequestRecord = { requestId: string; email: string };

const RECORD: RequestRecord = {
  requestId: "req_01JAB2E5H8K1M4P7R0T3V6XYZA",
  email: "lin.mei@example.test",
};
const BACKUP_CODES = [
  "7KQ2-M9XD",
  "P4LW-8RTZ",
  "H6CN-2VJB",
  "Q9FE-5YKA",
  "W3TG-7MUP",
  "B8ZR-4HNX",
  "C2VD-6QLS",
  "N5JY-3EWF",
];

// While active, clipboard writes reject as they do without permission, so every copy button shows
// its manual-copy fallback; the browser's own method returns when it ends or the Demo unmounts.
function useClipboardFailure(isActive: boolean) {
  useEffect(() => {
    // Absent outside secure contexts, where copying fails anyway.
    const clipboard: Clipboard | undefined = navigator.clipboard;
    if (!isActive || !clipboard) {
      return;
    }
    const own = Object.getOwnPropertyDescriptor(clipboard, "writeText");
    Object.defineProperty(clipboard, "writeText", {
      configurable: true,
      value: () =>
        Promise.reject(new DOMException("Simulated clipboard failure", "NotAllowedError")),
    });
    return () => {
      if (own) {
        Object.defineProperty(clipboard, "writeText", own);
      } else {
        Reflect.deleteProperty(clipboard, "writeText");
      }
    };
  }, [isActive]);
}

// The icon-only form beside copyable TenonDescriptions values and the labelled form of backup codes.
export function CopyExample() {
  const { t } = useTranslation(["demo"]);
  const [isClipboardFailing, setIsClipboardFailing] = useState(false);
  const [fallbackSlot, setFallbackSlot] = useState<HTMLDivElement | null>(null);
  useClipboardFailure(isClipboardFailing);
  const items: TenonDescriptionsItem<RequestRecord>[] = [
    { key: "requestId", label: t("displayDemo.sheet.requestId"), mono: true, copyable: true },
    { key: "email", label: t("displayDemo.fields.email"), copyable: true },
  ];
  return (
    <DemoBlock
      title={t("displayDemo.valueText.copyTitle")}
      description={t("displayDemo.valueText.copyDescription")}
      settings={
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={isClipboardFailing} onCheckedChange={setIsClipboardFailing} />
          {t("displayDemo.valueText.simulateCopyFailure")}
        </label>
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-2">
          <h3 className="text-xs font-medium text-muted-foreground">
            {t("displayDemo.valueText.iconOnly")}
          </h3>
          <TenonDescriptions data={RECORD} items={items} />
        </div>
        <div className="grid min-w-0 content-start gap-3">
          <h3 className="text-xs font-medium text-muted-foreground">
            {t("displayDemo.valueText.labelled")}
          </h3>
          <ul
            className="grid grid-cols-2 gap-2"
            aria-label={t("displayDemo.valueText.backupCodes")}
          >
            {BACKUP_CODES.map((code) => (
              <li
                key={code}
                className="min-w-0 rounded-md bg-muted px-3 py-2 font-mono text-sm break-all"
              >
                {code}
              </li>
            ))}
          </ul>
          <div>
            <TenonCopyButton
              value={BACKUP_CODES.join("\n")}
              label={t("displayDemo.valueText.backupCodes")}
              fallbackContainer={fallbackSlot}
            >
              {t("displayDemo.valueText.copyAll")}
            </TenonCopyButton>
          </div>
          <div ref={setFallbackSlot} className="empty:hidden" />
        </div>
      </div>
    </DemoBlock>
  );
}
