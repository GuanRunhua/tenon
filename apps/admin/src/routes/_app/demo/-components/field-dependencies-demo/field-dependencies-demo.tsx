import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { Button } from "#/components/ui/button.tsx";

import { ArrayDependencyDemo } from "./components/array-dependency-demo/array-dependency-demo.tsx";
import { ConditionalFieldsDemo } from "./components/conditional-fields-demo/conditional-fields-demo.tsx";
import { CountryCityDemo } from "./components/country-city-demo/country-city-demo.tsx";

const SCENES = ["location", "conditions", "amounts"] as const;

// Keep the existing Demo configuration while switching among the three approved dependency scenes.
export function FieldDependenciesDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo"]);
  const [scene, setScene] = useState<(typeof SCENES)[number]>("location");
  return (
    <>
      <nav className="mb-5 flex flex-wrap gap-2" aria-label={t("formDemo.dependencyFields.scenes")}>
        {SCENES.map((item) => (
          <Button
            key={item}
            type="button"
            variant={scene === item ? "secondary" : "ghost"}
            aria-current={scene === item ? "true" : undefined}
            onClick={() => setScene(item)}
          >
            {t(`formDemo.dependencyFields.${item}`)}
          </Button>
        ))}
      </nav>
      {scene === "location" && <CountryCityDemo config={config} />}
      {scene === "conditions" && <ConditionalFieldsDemo config={config} />}
      {scene === "amounts" && <ArrayDependencyDemo config={config} />}
    </>
  );
}
