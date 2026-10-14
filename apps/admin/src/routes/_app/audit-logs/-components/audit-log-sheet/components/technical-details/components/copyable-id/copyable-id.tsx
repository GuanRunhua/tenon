import { RiCheckLine, RiFileCopyLine } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";

type CopyableIdProps = { value: string; label: string };

// An exact identifier tells apart equal names; without clipboard access it is selected for manual copying.
export function CopyableId({ value, label }: CopyableIdProps) {
  const { t } = useTranslation(["audit-log"]);
  const text = useRef<HTMLSpanElement>(null);
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) {
      return;
    }
    const timer = setTimeout(() => setIsCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [isCopied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setIsCopied(true);
    } catch {
      if (text.current) {
        window.getSelection()?.selectAllChildren(text.current);
      }
    }
  }
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span ref={text} className="min-w-0 font-mono text-xs break-all">
        {value}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="shrink-0 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
        aria-label={t(isCopied ? "audit-log:sheet.copied" : "audit-log:sheet.copy", { label })}
        onClick={() => void copy()}
      >
        {isCopied ? <RiCheckLine aria-hidden="true" /> : <RiFileCopyLine aria-hidden="true" />}
      </Button>
    </span>
  );
}
