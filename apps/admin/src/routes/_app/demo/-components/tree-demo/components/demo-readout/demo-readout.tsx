type DemoReadoutProps = {
  label: string;
  // Shown as JSON, so null and strings stay distinguishable.
  value: unknown;
  // A comment line under the value, such as the units' names.
  note?: string;
};

// What an example reports, in monospace under its label; long values wrap.
export function DemoReadout({ label, value, note }: DemoReadoutProps) {
  return (
    <div className="min-w-0">
      <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
      <pre className="mt-2 rounded-lg bg-muted p-3 text-xs leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap">
        {JSON.stringify(value)}
        {note && `\n// ${note}`}
      </pre>
    </div>
  );
}
