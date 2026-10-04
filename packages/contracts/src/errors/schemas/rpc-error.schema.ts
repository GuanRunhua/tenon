import { z } from "zod";

import { publicErrorSchema } from "@tenon/exceptions";

export const rpcErrorDataSchema = z.strictObject({ tenon: publicErrorSchema });
