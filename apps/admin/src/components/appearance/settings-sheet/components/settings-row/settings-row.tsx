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
      <div className="settings-row-line">
        <div className="settings-row-label">
          <span id={labelId} data-settings-label="">
            {label}
          </span>
          {note && <SettingsInfo label={label} note={note} />}
          {extra}
        </div>
        {layout === "inline" && (
          <div className="settings-row-control">{children({ labelId, describedBy })}</div>
        )}
      </div>
      {layout === "stacked" && (
        <div className="settings-row-stacked">{children({ labelId, describedBy })}</div>
      )}
      {note && (
        <span id={noteId} className="sr-only">
          {note}
        </span>
      )}
      {reason && (
        <p id={sharedReasonId} className="settings-row-reason">
          {reason}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="settings-row-reason text-destructive">
          {error}
        </p>
      )}
      {actual && (
        <output id={actualId} className="settings-row-reason">
          {actual}
        </output>
      )}
    </div>
  );
}
