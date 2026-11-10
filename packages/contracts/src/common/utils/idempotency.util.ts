import { defineMeta } from "@orpc/contract";

export const [idempotency, getIdempotency] = defineMeta(
  "idempotency",
  (incoming: "required") => incoming,
);
