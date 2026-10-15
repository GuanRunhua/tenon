import { useTranslation } from "react-i18next";

type FormStateInspectorProps = {
  description: string;
  model: unknown;
  payload: unknown;
  selection?: { description: string; formattedValue: string };
};

// Every Demo stage shows its native model and last submitted payload the same way; JSON keeps
// null visible and leaves an absent key out. Long values wrap, so the panel never scrolls sideways.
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
      <pre
        className="rounded-lg bg-muted p-3 text-xs leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap"
        data-demo-model=""
      >
        {JSON.stringify(model, null, 2)}
      </pre>
      {selection && (
        <>
          <h3 className="mt-5 mb-2 text-sm font-medium">{t("formDemo.selection")}</h3>
          <p className="mb-3 text-xs text-muted-foreground">{selection.description}</p>
          <pre
            data-demo-selection=""
            className="rounded-lg bg-muted p-3 text-xs leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap"
          >
            {selection.formattedValue}
          </pre>
        </>
      )}
      <h3 className="mt-5 mb-2 text-sm font-medium">{t("formDemo.payload")}</h3>
      <pre
        className="rounded-lg bg-muted p-3 text-xs leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap"
        data-demo-payload=""
      >
        {payload === null ? "—" : JSON.stringify(payload, null, 2)}
      </pre>
    </aside>
  );
}
