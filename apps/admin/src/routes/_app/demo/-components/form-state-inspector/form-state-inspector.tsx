import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonJsonViewer } from "#/components/tenon/tenon-json-viewer/tenon-json-viewer.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";

type FormStateInspectorProps = {
  description: string;
  model: unknown;
  payload: unknown;
  selection?: { description: string; formattedValue: string };
};

// Defer formatting live form values until the disclosure is open.
export function FormStateInspector({
  description,
  model,
  payload,
  selection,
}: FormStateInspectorProps) {
  const { t } = useTranslation(["demo"]);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <details
      className="min-w-0 rounded-xl border bg-card"
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer rounded-xl px-5 py-3 text-sm font-medium pointer-coarse:min-h-11">
        {t("formDemo.inspect")}
      </summary>
      {isOpen && (
        <FormStateContent
          description={description}
          model={model}
          payload={payload}
          selection={selection}
        />
      )}
    </details>
  );
}

// Distinguish the live model and formatted selection from the last submitted payload.
function FormStateContent({ description, model, payload, selection }: FormStateInspectorProps) {
  const { t } = useTranslation(["demo"]);
  return (
    <div className="border-t p-5">
      <h2 className="font-semibold">{t("formDemo.model")}</h2>
      <p className="mt-1 mb-3 text-xs text-muted-foreground">{description}</p>
      <div data-demo-model="">
        <TenonJsonViewer
          value={model}
          inline="never"
          defaultExpandDepth={Number.POSITIVE_INFINITY}
          label={t("formDemo.model")}
        />
      </div>
      {selection && (
        <>
          <h3 className="mt-5 mb-2 text-sm font-medium">{t("formDemo.selection")}</h3>
          <p className="mb-3 text-xs text-muted-foreground">{selection.description}</p>
          <div data-demo-selection="">
            <TenonJsonViewer
              text={selection.formattedValue}
              defaultExpandDepth={Number.POSITIVE_INFINITY}
              label={t("formDemo.selection")}
            />
          </div>
        </>
      )}
      <h3 className="mt-5 mb-2 text-sm font-medium">{t("formDemo.payload")}</h3>
      <div data-demo-payload="">
        {payload === null ? (
          <TenonValue value={null} />
        ) : (
          <TenonJsonViewer
            value={payload}
            inline="never"
            defaultExpandDepth={Number.POSITIVE_INFINITY}
            label={t("formDemo.payload")}
          />
        )}
      </div>
    </div>
  );
}
