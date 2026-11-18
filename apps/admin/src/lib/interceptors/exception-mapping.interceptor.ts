import { ORPCError } from "@orpc/client";
import type { RPCLinkOptions } from "@orpc/client/fetch";
import { z } from "zod";

import { fetchBody, isGatewayStatus, toResponse } from "#/lib/utils/fetch.util.ts";
import {
  TenonCommunicationException,
  TenonRemoteException,
  publicErrorSchema,
} from "@tenon/exceptions";

const rpcErrorDataSchema = z.object({ tenon: publicErrorSchema });

// Preserve HTTP errors created before the RPC handler; the SDK otherwise treats their DTO as malformed.
export const fetchRpc: NonNullable<RPCLinkOptions<object>["fetch"]> = async (url, init) => {
  const result = await fetchBody(url, init);
  const { response, bytes } = result;
  const text = bytes === null ? "" : new TextDecoder().decode(bytes);
  // The native void response has no bytes, including when fetch exposes an empty ReadableStream.
  // RPCLink treats status 0 as a success, so a bodiless manual redirect still needs the checks below.
  if (response.ok && text.length === 0) {
    return toResponse(result);
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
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
  return toResponse(result);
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
