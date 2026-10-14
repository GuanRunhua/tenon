import { createContext, useContext, useMemo, useState } from "react";

import { getShortReferenceLabel } from "#/routes/_app/-utils/reference-label.util.ts";
import { VALUE_TYPES } from "@tenon/contracts";
import type { FilterFields } from "@tenon/contracts";

import type { ReferenceOption, ReferenceSource } from "../types/tenon-table.types.ts";

type ReferenceField = {
  // Without a page source the field is not offered, though retained criteria still need labels.
  source: ReferenceSource | undefined;
  resolveOption: (id: string) => ReferenceOption;
  remember: (options: readonly ReferenceOption[]) => void;
};

export const ReferenceFieldsContext = createContext<ReadonlyMap<string, ReferenceField>>(new Map());

// The table keeps picked labels per field, so remounted editors and quick-filter descriptions
// still name a selection; page-known rows come next and a short ID is the last resort.
export function useReferenceFields(
  filters: FilterFields,
  sources: Readonly<Record<string, ReferenceSource | undefined>>,
) {
  const [remembered, setRemembered] = useState<
    ReadonlyMap<string, ReadonlyMap<string, ReferenceOption>>
  >(() => new Map());
  return useMemo(() => {
    const fields = new Map<string, ReferenceField>();
    for (const [name, field] of Object.entries(filters)) {
      if (field.type !== VALUE_TYPES.REFERENCE) {
        continue;
      }
      const source = Object.hasOwn(sources, name) ? sources[name] : undefined;
      const picked = remembered.get(name);
      const known = new Map(
        [...(source?.knownOptions ?? []), ...(source?.nullOption ? [source.nullOption] : [])].map(
          (option) => [option.id, option] as const,
        ),
      );
      fields.set(name, {
        source,
        resolveOption: (id) =>
          picked?.get(id) ?? known.get(id) ?? { id, label: getShortReferenceLabel(id) },
        remember: (options) =>
          setRemembered((current) => {
            const next = new Map(current);
            next.set(
              name,
              new Map([
                ...(current.get(name) ?? []),
                ...options.map((option) => [option.id, option] as const),
              ]),
            );
            return next;
          }),
      });
    }
    return fields;
  }, [filters, sources, remembered]);
}

// Filter editors read one field's source and labels from the owning table.
export function useReferenceField(name: string) {
  return useContext(ReferenceFieldsContext).get(name);
}
