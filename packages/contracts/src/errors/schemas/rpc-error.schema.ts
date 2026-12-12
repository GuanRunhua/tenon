import { z } from "zod";

import { publicErrorSchema } from "@tenon/exceptions";

export type RpcErrorDataSchema = z.ZodObject<{ tenon: typeof publicErrorSchema }, z.core.$strict>;

export const rpcErrorDataSchema: RpcErrorDataSchema = z.strictObject({ tenon: publicErrorSchema });
