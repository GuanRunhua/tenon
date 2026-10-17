import { createColumnHelper } from "@tanstack/react-table";
import type { ColumnMeta } from "@tanstack/react-table";
import { expectTypeOf, it } from "vite-plus/test";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";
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
  expectTypeOf<Meta["grow"]>().toEqualTypeOf<boolean | number | undefined>();
  // @ts-expect-error Physical pin names are not TanStack logical sides.
  const physicalPin: Meta = { defaultPin: "left" };
  void [twoOwners, missingHandler, physicalPin];
});

it("types presentation options at the real accessor's row and value boundary", () => {
  type RecordRow = {
    id: string;
    name: string;
    createdAt: Date;
    amount: number;
    currency: string;
    status: "queued" | "ready" | null;
    enabled: boolean;
  };
  const helper = createColumnHelper<typeof TENON_TABLE_FEATURES, RecordRow>();
  const columns = helper.columns([
    helper.accessor("name", { meta: { valueType: "text", align: "start", empty: "None" } }),
    helper.accessor("name", { meta: { valueType: { type: "text" } } }),
    helper.accessor("createdAt", { meta: { valueType: "date" } }),
    helper.accessor("createdAt", { meta: { valueType: "dateTime" } }),
    helper.accessor("createdAt", {
      meta: { valueType: { type: "date", format: "yyyy-MM-dd", timeZone: "UTC" } },
    }),
    helper.accessor("createdAt", {
      meta: { valueType: { type: "dateTime", format: { year: "numeric" } } },
    }),
    helper.accessor("amount", { meta: { valueType: "number" } }),
    helper.accessor("amount", {
      meta: { valueType: { type: "number", format: { maximumFractionDigits: 1 } } },
    }),
    helper.accessor("amount", {
      meta: {
        valueType: { type: "money", currency: (row) => row.currency, unit: "minor", symbol: "$" },
        align: "end",
      },
    }),
    helper.accessor<"status", RecordRow["status"]>("status", {
      meta: {
        valueType: {
          type: "enum",
          options: {
            queued: { label: "common:lists.loading" },
            ready: { label: "common:actions.done", tone: "positive" },
          },
        },
      },
    }),
    helper.accessor("createdAt", {
      meta: { valueType: { type: "dateTime", relative: true } },
    }),
    helper.accessor("createdAt", {
      meta: { valueType: { type: "date", relative: { cutoffDays: 30 } } },
    }),
    helper.accessor("enabled", { meta: { valueType: "boolean", mono: true } }),
    helper.accessor("enabled", {
      meta: {
        valueType: {
          type: "boolean",
          options: {
            true: { label: "common:actions.done", tone: "positive" },
            false: { label: "common:actions.cancel" },
          },
        },
      },
    }),
  ]);
  expectTypeOf(columns).not.toBeAny();
  helper.accessor("amount", {
    // @ts-expect-error Money formatting accepts Intl options, never a date pattern.
    meta: { valueType: { type: "money", currency: "AUD", format: "yyyy" } },
  });
  helper.accessor("amount", {
    // @ts-expect-error Currency is a money-only option.
    meta: { valueType: { type: "number", currency: "AUD" } },
  });
  helper.accessor("amount", {
    meta: {
      // @ts-expect-error Currency callbacks read the actual row, so misspelled fields fail.
      valueType: { type: "money", currency: (row) => row.curency },
    },
  });
  helper.accessor<"status", RecordRow["status"]>("status", {
    // @ts-expect-error Nullable enum columns still need every non-null member.
    meta: { valueType: { type: "enum", options: { ready: { label: "common:actions.done" } } } },
  });
  helper.accessor<"amount", RecordRow["amount"]>("amount", {
    // @ts-expect-error The complete numeric accessor cannot declare string enum metadata.
    meta: { valueType: { type: "enum", options: {} } },
  });
  helper.accessor("enabled", {
    // @ts-expect-error Boolean values cannot declare dates.
    meta: { valueType: "date" },
  });
  helper.accessor("enabled", {
    meta: {
      // @ts-expect-error Boolean options need both the true and the false entry.
      valueType: { type: "boolean", options: { true: { label: "common:actions.done" } } },
    },
  });
  helper.accessor("amount", {
    // @ts-expect-error Relative wording is a date option.
    meta: { valueType: { type: "number", relative: true } },
  });
});
