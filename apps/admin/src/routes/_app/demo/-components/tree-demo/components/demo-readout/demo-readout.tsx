import { TenonJsonViewer } from "#/components/tenon/tenon-json-viewer/tenon-json-viewer.tsx";

type DemoReadoutProps = {
  label: string;
  // Shown as JSON, so null and strings stay distinguishable.
  value: unknown;
  // A comment line under the value, such as the units' names.
  note?: string;
};

// What an example reports, in the JSON viewer under its label, with an optional comment line.
export function DemoReadout({ label, value, note }: DemoReadoutProps) {
  return (
    <div className="min-w-0">
      <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
      <div className="mt-2">
        <TenonJsonViewer
          value={value}
          defaultExpandDepth={Number.POSITIVE_INFINITY}
          label={label}
        />
        {note && <div className="mt-1 font-mono text-xs text-muted-foreground">{`// ${note}`}</div>}
      </div>
    </div>
  );
}
