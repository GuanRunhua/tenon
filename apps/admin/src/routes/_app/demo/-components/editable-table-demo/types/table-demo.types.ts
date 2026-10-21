import type { z } from "zod";

import type { createTableDemoFixture } from "../factories/table-demo-fixture.factory.ts";
import type {
  tableDemoFormSchema,
  tableDemoRecordSchema,
  tableDemoSearchConfig,
  tableDemoWriteSchema,
} from "../schemas/table-demo.schema.ts";

export type TableDemoView = "row" | "external" | "multiple";
export type TableDemoGroup = "operations" | "notifications";
export type TableDemoResult =
  | "success"
  | "rejected"
  | "false"
  | "unconfirmed"
  | "delayed"
  | "filtered"
  | "postAck";
export type TableDemoPolicy = "allow" | "wait" | "deny";
export type TableDemoRecord = z.output<typeof tableDemoRecordSchema>;
export type TableDemoModel = z.output<typeof tableDemoFormSchema>;
export type TableDemoWrite = z.output<typeof tableDemoWriteSchema>;
export type TableDemoInput = z.output<typeof tableDemoSearchConfig.offsetInput>;
export type TableDemoPage = z.output<typeof tableDemoSearchConfig.offsetOutput>;
export type TableDemoFixture = ReturnType<typeof createTableDemoFixture>;
