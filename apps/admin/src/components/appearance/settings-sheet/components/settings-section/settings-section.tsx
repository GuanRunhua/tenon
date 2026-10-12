import { useId } from "react";
import type { ReactNode } from "react";

import { SettingsInfo } from "../settings-info/settings-info.tsx";

// Section dividers group related immediate-save rows without adding another state owner.
export function SettingsSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="settings-section" aria-labelledby={id}>
      <h3 id={id} className="settings-section-title">
        {title}
        {note && <SettingsInfo label={title} note={note} />}
      </h3>
      {children}
    </section>
  );
}
