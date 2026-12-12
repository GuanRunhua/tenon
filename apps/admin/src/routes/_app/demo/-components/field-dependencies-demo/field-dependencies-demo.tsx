import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";

import { ArrayDependencyDemo } from "./components/array-dependency-demo/array-dependency-demo.tsx";
import { ConditionalFieldsDemo } from "./components/conditional-fields-demo/conditional-fields-demo.tsx";
import { CountryCityDemo } from "./components/country-city-demo/country-city-demo.tsx";

// Keep all three models mounted while comparing independent linkage rules.
export function FieldDependenciesDemo({ config }: { config: TenonFormConfig }) {
  return (
    <div className="grid grid-cols-1 gap-5">
      <CountryCityDemo config={config} />
      <ConditionalFieldsDemo config={config} />
      <ArrayDependencyDemo config={config} />
    </div>
  );
}
