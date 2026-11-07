import { ORPCError } from "@orpc/client";
import type { RPCLinkOptions } from "@orpc/client/fetch";
import { z } from "zod";

import { fetchWithTransportErrors, isGatewayStatus } from "#/lib/utils/fetch.util.ts";
import {
  TenonCommunicationException,
  TenonRemoteException,
  publicErrorSchema,
} from "@tenon/exceptions";

const rpcErrorDataSchema = z.object({ tenon: publicErrorSchema });

// Preserve HTTP errors created before the RPC handler; the SDK otherwise treats their DTO as malformed.
export const fetchRpc: NonNullable<RPCLinkOptions<object>["fetch"]> = async (url, init) => {
  const response = await fetchWithTransportErrors(url, init);
  // The native void response has no bytes, including when fetch exposes an empty ReadableStream.
  if (response.ok && (await response.clone().text()).length === 0) {
    return response;
  }
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => undefined);
  const isRpcEnvelope =
    response.headers.get("content-type")?.split(";")[0]?.trim() === "application/json" &&
    typeof body === "object" &&
    body !== null &&
    Object.hasOwn(body, "json");
  if (!response.ok) {
    const parsed = publicErrorSchema.safeParse(body);
    if (parsed.success) {
      throw new TenonRemoteException(parsed.data);
    }
    if (isGatewayStatus(response.status) && !isRpcEnvelope) {
      throw new TenonCommunicationException("gateway");
    }
  }
  // Other current outputs are JSON; RPCLink also accepts streams, which would hide a proxy HTML page.
  if (!isRpcEnvelope) {
    throw new TenonCommunicationException("malformed");
  }
  return response;
};

// UI and query consumers see only Tenon exceptions; SDK envelopes stay at this boundary.
export const mapRpcException: NonNullable<RPCLinkOptions<object>["interceptors"]>[number] = async (
  options,
) => {
  try {
    return await options.next();
  } catch (error) {
    if (error instanceof ORPCError) {
      const parsed = rpcErrorDataSchema.safeParse(error.data);
      if (parsed.success && parsed.data.tenon.code === error.code) {
        throw new TenonRemoteException(parsed.data.tenon, { cause: error });
      }
      throw new TenonCommunicationException("malformed", { cause: error });
    }
    throw error;
  }
};
