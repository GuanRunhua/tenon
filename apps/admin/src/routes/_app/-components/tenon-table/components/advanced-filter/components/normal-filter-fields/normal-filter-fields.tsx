import type { OrdinaryFilterValue } from "#/routes/_app/-types/list-search.types.ts";
import {
  readOrdinaryFilterValue,
  toOrdinaryFilterTree,
} from "#/routes/_app/-utils/ordinary-filter.util.ts";
import type { FilterFields, SearchConfig } from "@tenon/contracts";

import { FilterField } from "../../../filter-field/filter-field.tsx";

type NormalFilterFieldsProps<Config extends SearchConfig> = {
  config: Config;
  fields: FilterFields;
  values: Readonly<Record<string, OrdinaryFilterValue | undefined>>;
  onChange: (values: Readonly<Record<string, OrdinaryFilterValue | undefined>>) => void;
  onValidityChange: (name: string, valid: boolean) => void;
  labelField: (name: string) => string;
  labelValue: (name: string, value: string | boolean) => string;
  valueGroups?: (
    name: string,
  ) => readonly { label: string; values: readonly (string | boolean)[] }[] | undefined;
};

// Fixed fields directly edit typed ordinary values, retaining criteria hidden by presentation metadata.
export function NormalFilterFields<Config extends SearchConfig>({
  config,
  fields,
  values,
  onChange,
  onValidityChange,
  labelField,
  labelValue,
  valueGroups,
}: NormalFilterFieldsProps<Config>) {
  return (
    <div className="grid gap-x-6 gap-y-4 @min-[40rem]/normal-filter:grid-cols-2 @min-[64rem]/normal-filter:grid-cols-3">
      {Object.entries(fields).map(([name, field]) => {
        const value = readOrdinaryFilterValue(values, name);
        const invalid =
          value !== undefined && !toOrdinaryFilterTree({ [name]: value }, config).success;
        return (
          <FilterField
            key={name}
            name={name}
            field={field}
            label={labelField(name)}
            value={value}
            invalid={invalid}
            labelValue={(value) => labelValue(name, value)}
            groups={valueGroups?.(name)}
            onChange={(value) => onChange({ ...values, [name]: value })}
            onValidityChange={(valid) => onValidityChange(name, valid)}
          />
        );
      })}
    </div>
  );
}
