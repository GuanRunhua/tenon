import { useTranslation } from "react-i18next";

import { TenonJsonViewer } from "#/components/tenon/tenon-json-viewer/tenon-json-viewer.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";

type FormStateInspectorProps = {
  description: string;
  model: unknown;
  payload: unknown;
  selection?: { description: string; formattedValue: string };
};

// Every Demo stage shows its native model and last submitted payload the same way, fully expanded
// in the JSON viewer: null stays visible and an absent key is left out. A payload not submitted yet
// reads as the empty value.
export function FormStateInspector({
  description,
  model,
  payload,
  selection,
}: FormStateInspectorProps) {
  const { t } = useTranslation(["demo"]);
  return (
    <aside className="rounded-xl border bg-card p-5" aria-label={t("formDemo.inspector")}>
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
    </aside>
  );
}
