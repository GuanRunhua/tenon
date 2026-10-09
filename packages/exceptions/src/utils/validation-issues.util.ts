import { VALIDATION_RULES } from "#/constants/validation-rules.constants.ts";
import { validationIssueSchema } from "#/schemas/validation-issue.schema.ts";
import type { ValidationIssue } from "#/schemas/validation-issue.schema.ts";

// Narrow unknown validator metadata before reading its structured fields.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// Standard Schema allows key objects; unsupported segments become a form-level issue.
function getPath(value: unknown): (string | number)[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const segments = value.map((segment: unknown) => (isRecord(segment) ? segment.key : segment));
  const path = segments.filter(
    (segment): segment is string | number =>
      typeof segment === "string" ||
      (typeof segment === "number" && Number.isInteger(segment) && segment >= 0),
  );
  return path.length === segments.length ? path : [];
}

// Convert only structured constraint fields; message text and submitted values are never inspected.
export function toValidationIssues(issues: readonly unknown[]): ValidationIssue[] {
  return issues.map((issue) => {
    const source = isRecord(issue) ? issue : {};
    const path = getPath(source.path);
    if (source.code === "too_small" || source.code === "too_big") {
      const isMinimum = source.code === "too_small";
      const bound = isMinimum ? source.minimum : source.maximum;
      if (source.origin === "string" || source.origin === "array") {
        return validationIssueSchema.parse({
          path,
          code: isMinimum ? VALIDATION_RULES.MIN_LENGTH.code : VALIDATION_RULES.MAX_LENGTH.code,
          params: isMinimum ? { min: bound } : { max: bound },
        });
      }
      if (source.origin === "number") {
        return validationIssueSchema.parse({
          path,
          code: isMinimum ? VALIDATION_RULES.MIN_VALUE.code : VALIDATION_RULES.MAX_VALUE.code,
          params: { ...(isMinimum ? { min: bound } : { max: bound }), inclusive: source.inclusive },
        });
      }
    }
    if (
      source.code === "custom" &&
      isRecord(source.params) &&
      source.params.rule === VALIDATION_RULES.PASSWORD_MISMATCH.code
    ) {
      return { path, code: VALIDATION_RULES.PASSWORD_MISMATCH.code };
    }
    if (
      source.code === "custom" &&
      isRecord(source.params) &&
      source.params.rule === VALIDATION_RULES.PERMISSION_READ_REQUIRED.code
    ) {
      return validationIssueSchema.parse({
        path,
        code: VALIDATION_RULES.PERMISSION_READ_REQUIRED.code,
        params: { permission: source.params.permission },
      });
    }
    if (source.code === "invalid_type") {
      return { path, code: VALIDATION_RULES.INVALID_TYPE.code };
    }
    // The format name (such as "email") lets clients word the hint; the value itself stays private.
    if (source.code === "invalid_format" && typeof source.format === "string") {
      return validationIssueSchema.parse({
        path,
        code: VALIDATION_RULES.INVALID_FORMAT.code,
        params: { format: source.format },
      });
    }
    return { path, code: VALIDATION_RULES.INVALID_VALUE.code };
  });
}
