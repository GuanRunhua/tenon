import { createColumnHelper } from "@tanstack/react-table";
import type { AccessorKeyColumnDef } from "@tanstack/react-table";
import { expect, expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import type { TenonTableProps, TENON_TABLE_FEATURES } from "./tenon-table.tsx";

// The public TenonTable type contract needs no DOM; it runs in Node beside the browser tests.
const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    title: z.string(),
    status: z.enum(["queued", "ready"]),
    enabled: z.boolean(),
    rank: z.number(),
    priority: z.number(),
    code: z.enum(["", "all"]),
  }),
  fields: {
    title: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    priority: { valueType: VALUE_TYPES.NUMBER, search: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    rank: { valueType: VALUE_TYPES.NUMBER, search: true, sort: true },
    code: { valueType: VALUE_TYPES.ENUM, search: true },
  },
  defaultSort: "title",
  defaultPageSize: 50,
});
type Input = z.output<typeof DEFINITION.offsetInput>;
type Page = z.output<typeof DEFINITION.offsetOutput>;
const ENUM_OPTIONS = {
  queued: { label: "common:lists.loading" },
  ready: { label: "common:actions.done" },
} satisfies EnumOptions<"queued" | "ready">;

it("keeps the public API inferred and excludes tools, pagination and draft tokens", () => {
  type Props = TenonTableProps<typeof DEFINITION>;
  expectTypeOf<Props["table"]["input"]>().toEqualTypeOf<Input>();
  expectTypeOf<NonNullable<Props["table"]["query"]["data"]>>().toEqualTypeOf<Page>();
  expectTypeOf<Extract<keyof Props, "rowClassName" | "tableRef">>().toEqualTypeOf<never>();
  expectTypeOf<
    Extract<keyof Props, "tools" | "pagination" | "draftScope" | "query">
  >().toEqualTypeOf<never>();
  expectTypeOf<
    Extract<keyof NonNullable<Props["filterLabels"]>, "missing">
  >().toEqualTypeOf<never>();
  type CursorProps = TenonTableProps<typeof DEFINITION, "cursor">;
  expectTypeOf<CursorProps>().toBeObject();
  const valid: EnumOptions<"queued" | "ready"> = ENUM_OPTIONS;
  // @ts-expect-error Every declared enum member needs one label.
  const missing: EnumOptions<"queued" | "ready"> = { queued: ENUM_OPTIONS.queued };
  // @ts-expect-error Rank options retain their numeric contract.
  const wrong: Props["filterLabels"] = { rank: { options: [{ value: "0", label: "Zero" }] } };
  expect(valid.ready.label).toBe("common:actions.done");
  expect(missing).toBeDefined();
  expect(wrong).toBeDefined();
});

it("checks enum metadata against real accessor values, including nullable string unions", () => {
  type MetadataRow = { id: string; status: "queued" | "ready" | null; rank: number };
  const helper = createColumnHelper<typeof TENON_TABLE_FEATURES, MetadataRow>();
  // Pin the row field so the helper's metadata inference cannot erase its nullable member.
  const status = helper.accessor<"status", MetadataRow["status"]>("status", {
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  });
  const enumType = status.meta?.valueType;
  const options =
    typeof enumType === "object" && enumType.type === "enum" ? enumType.options : undefined;
  expectTypeOf(options).toEqualTypeOf<EnumOptions<"queued" | "ready"> | undefined>();
  expectTypeOf(status).toEqualTypeOf<
    AccessorKeyColumnDef<typeof TENON_TABLE_FEATURES, MetadataRow, MetadataRow["status"]>
  >();
  expect(options?.ready.label).toBe("common:actions.done");
  // The upstream helper can narrow TValue from inline metadata; this real column pins the full row field.
  const missing = helper.accessor<"status", MetadataRow["status"]>("status", {
    // @ts-expect-error A string-union accessor requires labels for every non-null enum member.
    meta: { valueType: { type: "enum", options: { queued: ENUM_OPTIONS.queued } } },
  });
  expectTypeOf(missing).toEqualTypeOf<
    AccessorKeyColumnDef<typeof TENON_TABLE_FEATURES, MetadataRow, MetadataRow["status"]>
  >();
  helper.accessor("rank", {
    // @ts-expect-error Numeric accessor values cannot use enum metadata.
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  });
  helper.accessor("status", {
    // @ts-expect-error Only the implemented enum discriminator is a valid value type.
    meta: { valueType: { type: "missing", options: ENUM_OPTIONS } },
  });
});
