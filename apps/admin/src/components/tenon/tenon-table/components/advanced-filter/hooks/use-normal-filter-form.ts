import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useTranslation } from "react-i18next";

import type { SearchConfig } from "@tenon/contracts";

import type { NormalFilterValues } from "../../../types/list-search.types.ts";
import { toNormalFilterTree } from "../../../utils/normal-filter.util.ts";
import {
  createNormalFilterModel,
  projectNormalFilters,
} from "../utils/normal-filter-model.util.ts";
import type { NormalFilterModel } from "../utils/normal-filter-model.util.ts";

// The native form owns every normal draft, including configured fields not currently rendered.
export function useNormalFilterForm<Config extends SearchConfig>(
  config: Config,
  values: NormalFilterValues<Config>,
  onSubmit: (model: NormalFilterModel) => void,
) {
  const { t } = useTranslation(["common"]);
  return useForm({
    defaultValues: createNormalFilterModel(config.filters, values),
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: ({ value }) =>
        toNormalFilterTree(projectNormalFilters(config.filters, value), config).success
          ? undefined
          : t("lists.incompleteFilters"),
    },
    onSubmit: ({ value }) => onSubmit(value),
  });
}
export type NormalFilterForm = ReturnType<typeof useNormalFilterForm>;
