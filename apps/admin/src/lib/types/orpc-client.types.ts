import type { Client } from "@orpc/client";

import type { TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

export type TenonClientError = TenonRemoteException | TenonCommunicationException | Error;
export type TenonClientContext = { idempotencyKey?: string };

// Remap only leaf errors through the public SDK type; inputs, outputs and contexts keep their inference.
export type TenonClient<ClientTree> =
  ClientTree extends Client<infer Context, infer Input, infer Output, infer _Error>
    ? Client<Context, Input, Output, TenonClientError>
    : { [Key in keyof ClientTree]: TenonClient<ClientTree[Key]> };
