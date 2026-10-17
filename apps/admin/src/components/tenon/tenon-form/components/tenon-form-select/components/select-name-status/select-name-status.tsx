import { useTranslation } from "react-i18next";

import type { SelectedName } from "#/components/tenon/tenon-select-overflow/types/tenon-select-overflow.types.ts";

import { getOptionText } from "../../utils/select-option.util.ts";

type SelectNameStatusProps<Value> = {
  // The selected values whose name state the field reports, in model order.
  values: readonly Value[];
  getName: (value: Value) => SelectedName<Value>;
};

// The Select's one polite live region for selected names, visually hidden: a failed read
// announces "Name unavailable", and after Retry the names that came back, joined as a list, plus
// "Name unavailable" for any still missing. A value still loading adds nothing.
export function SelectNameStatus<Value>({ values, getName }: SelectNameStatusProps<Value>) {
  const { t, i18n } = useTranslation(["common"]);
  const names = values.map(getName);
  const texts = names.flatMap((name) =>
    name.status === "known" ? [getOptionText(name.option)] : [],
  );
  if (names.some((name) => name.status === "failed" || name.status === "missing")) {
    texts.push(t("form.nameUnavailable"));
  }
  return (
    <span role="status" className="sr-only">
      {new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(texts)}
    </span>
  );
}
