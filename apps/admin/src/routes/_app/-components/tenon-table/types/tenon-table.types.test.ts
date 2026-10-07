import type { ColumnMeta } from "@tanstack/react-table";
import { expectTypeOf, it } from "vite-plus/test";

import type { TENON_TABLE_FEATURES } from "#/routes/_app/-components/tenon-table/constants/tenon-table.constants.ts";

import type { TenonTableSettingsProp } from "./tenon-table.types.ts";

it("accepts exactly one settings owner and native logical pin sides", () => {
  expectTypeOf({ persistenceKey: "records" }).toExtend<TenonTableSettingsProp>();
  expectTypeOf({
    persistenceKey: "records",
    onChange: () => {},
  }).toExtend<TenonTableSettingsProp>();
  expectTypeOf({ value: null, onChange: () => {} }).toExtend<TenonTableSettingsProp>();
  // @ts-expect-error Storage and controlled settings are mutually exclusive.
  const twoOwners: TenonTableSettingsProp = {
    persistenceKey: "records",
    value: null,
    onChange: () => {},
  };
  // @ts-expect-error A controlled value needs its change handler.
  const missingHandler: TenonTableSettingsProp = { value: null };
  type Meta = ColumnMeta<typeof TENON_TABLE_FEATURES, { id: string }, string>;
  expectTypeOf<Meta["defaultPin"]>().toEqualTypeOf<"start" | "end" | undefined>();
  // @ts-expect-error Physical pin names are not TanStack logical sides.
  const physicalPin: Meta = { defaultPin: "left" };
  void [twoOwners, missingHandler, physicalPin];
});
