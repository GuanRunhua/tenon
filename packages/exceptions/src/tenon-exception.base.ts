import type { z } from "zod";

import { TENON_ERRORS } from "./constants/tenon-errors.constants.ts";
import type {
  TenonErrorDefinition,
  TenonErrorKind,
  TenonDefinitionOfKind,
} from "./constants/tenon-errors.constants.ts";
import { publicErrorSchema } from "./schemas/public-error.schema.ts";
import type { PublicError } from "./schemas/public-error.schema.ts";

type PublicDataOf<Definition> = Definition extends { data: z.ZodType }
  ? z.input<Definition["data"]>
  : never;

// Public data is typed per kind: a constructor cannot declare its own type parameters, and a
// generic class would widen `instanceof` narrowing, so the definitions of one kind share a shape.
export type TenonExceptionOptions<Definition extends TenonErrorDefinition = TenonErrorDefinition> =
  {
    cause?: unknown;
    data?: PublicDataOf<Definition>;
  };

// The shared root carries diagnostics locally; transport adapters choose what becomes public.
export abstract class TenonException extends Error {
  abstract readonly kind: TenonErrorKind | "communication";

  protected constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

// Registered text is the default; only the internal subclass supplies a separate diagnostic message.
class RegisteredException<Definition extends TenonErrorDefinition> extends TenonException {
  readonly code: Definition["code"];
  readonly codeNumber: Definition["codeNumber"];
  readonly kind: Definition["kind"];
  readonly data?: unknown;

  protected constructor(
    definition: Definition,
    options?: { cause?: unknown; data?: unknown },
    diagnosticMessage?: string,
  ) {
    super(diagnosticMessage ?? definition.message, options);
    this.code = definition.code;
    this.codeNumber = definition.codeNumber;
    this.kind = definition.kind;
    this.data = options?.data;
  }
}

export class TenonBusinessException extends RegisteredException<TenonDefinitionOfKind<"business">> {
  constructor(
    definition: TenonDefinitionOfKind<"business">,
    options?: TenonExceptionOptions<TenonDefinitionOfKind<"business">>,
  ) {
    super(definition, options);
  }
}

export class TenonInternalException extends RegisteredException<
  typeof TENON_ERRORS.INTERNAL_SERVER_ERROR
> {
  constructor(options?: { cause?: unknown; message?: string }) {
    super(TENON_ERRORS.INTERNAL_SERVER_ERROR, options, options?.message);
  }
}

export class TenonValidationException extends RegisteredException<
  TenonDefinitionOfKind<"validation">
> {
  constructor(
    definition: TenonDefinitionOfKind<"validation">,
    options?: TenonExceptionOptions<TenonDefinitionOfKind<"validation">>,
  ) {
    super(definition, options);
  }
}

export class TenonUnauthorizedException extends RegisteredException<
  TenonDefinitionOfKind<"unauthorized">
> {
  constructor(
    definition: TenonDefinitionOfKind<"unauthorized">,
    options?: TenonExceptionOptions<TenonDefinitionOfKind<"unauthorized">>,
  ) {
    super(definition, options);
  }
}

export class TenonForbiddenException extends RegisteredException<
  TenonDefinitionOfKind<"forbidden">
> {
  constructor(
    definition: TenonDefinitionOfKind<"forbidden">,
    options?: TenonExceptionOptions<TenonDefinitionOfKind<"forbidden">>,
  ) {
    super(definition, options);
  }
}

export class TenonNotFoundException extends RegisteredException<
  TenonDefinitionOfKind<"not_found">
> {
  constructor(
    definition: TenonDefinitionOfKind<"not_found">,
    options?: TenonExceptionOptions<TenonDefinitionOfKind<"not_found">>,
  ) {
    super(definition, options);
  }
}

export class TenonConflictException extends RegisteredException<TenonDefinitionOfKind<"conflict">> {
  constructor(
    definition: TenonDefinitionOfKind<"conflict">,
    options?: TenonExceptionOptions<TenonDefinitionOfKind<"conflict">>,
  ) {
    super(definition, options);
  }
}

// Remote errors restore only validated public fields; their cause remains local to the client.
export class TenonRemoteException extends RegisteredException<TenonErrorDefinition> {
  readonly requestId?: string;

  constructor(value: PublicError, options?: ErrorOptions) {
    const dto = publicErrorSchema.parse(value);
    super(TENON_ERRORS[dto.code], { cause: options?.cause, data: dto.data });
    this.requestId = dto.requestId;
  }
}

export type CommunicationReason = "network" | "gateway" | "malformed" | "timeout" | "cancelled";

// These failures have no trusted server identity or number; consumers decide recovery by reason.
export class TenonCommunicationException extends TenonException {
  readonly kind = "communication";
  readonly reason: CommunicationReason;

  constructor(reason: CommunicationReason, options?: ErrorOptions) {
    super("The request did not produce a valid server response.", options);
    this.reason = reason;
  }
}
