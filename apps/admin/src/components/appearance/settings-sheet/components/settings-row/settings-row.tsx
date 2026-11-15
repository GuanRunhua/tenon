import { useId } from "react";
import type { ReactNode } from "react";

import { SettingsInfo } from "../settings-info/settings-info.tsx";

type SettingsRowProps = {
  label: string;
  note?: string;
  reason?: string;
  actual?: string;
  reasonId?: string;
  error?: string;
  extra?: ReactNode;
  layout?: "inline" | "stacked";
  children: (association: { labelId: string; describedBy: string | undefined }) => ReactNode;
};

// A Settings row owns its label and persistent descriptions without business-form geometry.
export function SettingsRow({
  label,
  note,
  reason,
  actual,
  reasonId,
  error,
  extra,
  layout = "inline",
  children,
}: SettingsRowProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const noteId = `${id}-note`;
  const sharedReasonId = reasonId ?? `${id}-reason`;
  const errorId = `${id}-error`;
  const actualId = `${id}-actual`;
  const describedBy =
    [
      note ? noteId : undefined,
      reason || reasonId ? sharedReasonId : undefined,
      actual ? actualId : undefined,
      error ? errorId : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="settings-row" data-settings-row="" data-layout={layout}>
      <div className="settings-row-line flex min-h-10 items-center justify-between gap-3 pointer-coarse:min-h-tn-touch">
        <div className="flex min-w-0 flex-1 items-center gap-1 text-sm wrap-anywhere">
          <span id={labelId} data-settings-label="">
            {label}
          </span>
          {note && <SettingsInfo label={label} note={note} />}
          {extra}
        </div>
        {layout === "inline" && (
          <div className="settings-row-control max-w-[62%] flex-none has-[.settings-number]:max-w-none">
            {children({ labelId, describedBy })}
          </div>
        )}
      </div>
      {layout === "stacked" && (
        <div className="settings-row-stacked mt-2">{children({ labelId, describedBy })}</div>
      )}
      {note && (
        <span id={noteId} className="sr-only">
          {note}
        </span>
      )}
      {reason && (
        <p
          id={sharedReasonId}
          className="settings-row-reason mt-0.5 mb-1.5 text-xs text-muted-foreground"
        >
          {reason}
        </p>
      )}
      {error && (
        <p
          id={errorId}
          role="alert"
          className="settings-row-reason mt-0.5 mb-1.5 text-xs text-tn-error-fg"
        >
          {error}
        </p>
      )}
      {actual && (
        <output
          id={actualId}
          className="settings-row-reason mt-0.5 mb-1.5 text-xs text-muted-foreground"
        >
          {actual}
        </output>
      )}
    </div>
  );
}
