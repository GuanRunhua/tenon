import type { ReactNode } from "react";

import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { TenonRemoteException } from "@tenon/exceptions";

import type { FieldPresentation } from "../hooks/use-tenon-form-scope.ts";
import type { TenonServerFeedbackState } from "../types/tenon-form-feedback.types.ts";
import { getTenonFieldFeedback, getTenonServerFeedback } from "./form-feedback.util.ts";

type SummaryContent = {
  rootMessages: string[];
  rows: { name: string; label: ReactNode; feedback: string }[];
  references: [string, TenonRemoteException][];
};

// Derive hidden/unrendered field and root issues from native state and the form's server feedback.
// Before a submission, only explicitly revealed field names are listed; root issues still wait.
// Server feedback exists only after a managed attempt, so it is listed whenever it applies.
export function getSummaryContent(
  state: { submissionAttempts: number; errorMap: unknown; fieldMeta: unknown },
  presentations: ReadonlyMap<string, FieldPresentation>,
  revealed: ReadonlySet<string>,
  translate: Parameters<typeof getTenonFieldFeedback>[1],
  server: TenonServerFeedbackState,
): SummaryContent {
  const entries = new Map<
    string,
    { label: ReactNode; errorMap: unknown; serverErrors?: readonly unknown[] }
  >();
  const rootErrorMap: Record<string, unknown[]> = {};
  const isSubmitted = state.submissionAttempts > 0;
  if (isSubmitted || revealed.size > 0) {
    if (isRecord(state.fieldMeta)) {
      for (const [name, meta] of Object.entries(state.fieldMeta)) {
        if (name === "" || (!isSubmitted && !revealed.has(name))) {
          continue;
        }
        const presentation = presentations.get(name);
        if (!presentation?.isVisible && isRecord(meta) && meta.errorMap) {
          entries.set(name, { label: presentation?.label ?? name, errorMap: meta.errorMap });
        }
      }
    }
    if (isSubmitted && isRecord(state.errorMap)) {
      for (const [slot, error] of Object.entries(state.errorMap)) {
        let schemaIssues: Record<string, unknown[]> | undefined;
        if (isSchemaIssueMap(error)) {
          schemaIssues = error;
        } else if (isRecord(error) && isSchemaIssueMap(error.form)) {
          schemaIssues = error.form;
        }
        let rootError: unknown = error;
        if (schemaIssues) {
          rootError = schemaIssues[""];
        } else if (isRecord(error) && ("fields" in error || "form" in error)) {
          rootError = error.form;
        }
        if (rootError) {
          rootErrorMap[slot] = Array.isArray(rootError) ? rootError : [rootError];
        }
        const fieldErrors =
          schemaIssues ?? (isRecord(error) && isRecord(error.fields) ? error.fields : undefined);
        if (fieldErrors) {
          for (const [name, issues] of Object.entries(fieldErrors)) {
            const presentation = presentations.get(name);
            if (
              name !== "" &&
              !presentation?.isVisible &&
              (!isRecord(state.fieldMeta) || !isRecord(state.fieldMeta[name]))
            ) {
              entries.set(name, {
                label: presentation?.label ?? name,
                errorMap: { [slot]: issues },
              });
            }
          }
        }
      }
    }
  }
  // A registered hidden or unmounted field keeps its server issue in its summary row.
  for (const [name, issues] of server.fields) {
    const presentation = presentations.get(name);
    if (!presentation?.isVisible) {
      const entry = entries.get(name);
      entries.set(name, {
        label: entry?.label ?? presentation?.label ?? name,
        errorMap: entry?.errorMap,
        serverErrors: issues,
      });
    }
  }
  const rows = [...entries]
    .map(([name, entry]) => ({
      name,
      label: entry.label,
      feedback: [
        ...new Set([
          ...getTenonFieldFeedback(entry.errorMap, translate),
          ...getTenonServerFeedback(entry.serverErrors ?? [], translate),
        ]),
      ].join(" · "),
    }))
    .filter((entry) => entry.feedback.length > 0);
  const references = new Map<string, TenonRemoteException>();
  for (const error of [...Object.values(rootErrorMap).flat(), ...server.formErrors]) {
    if (error instanceof TenonRemoteException) {
      references.set(`${error.codeNumber}:${error.requestId ?? ""}`, error);
    }
  }
  // Form-level server failures use write copy: remote errors their registry text, communication
  // failures the unconfirmed-write text and local failures the generic text.
  const serverMessages = server.formErrors.flatMap(
    (error) => getErrorMessage(error, translate, "write") ?? [],
  );
  return {
    rootMessages: [
      ...new Set([...getTenonFieldFeedback(rootErrorMap, translate), ...serverMessages]),
    ],
    rows,
    references: [...references],
  };
}

// Native writes replace error maps on every edit, so compare the visible text, labels and references.
export function isSameSummaryContent(before: SummaryContent, after: SummaryContent) {
  return (
    before.rootMessages.length === after.rootMessages.length &&
    before.rootMessages.every((message, index) => message === after.rootMessages[index]) &&
    before.rows.length === after.rows.length &&
    before.rows.every((row, index) => {
      const next = after.rows[index];
      return next?.name === row.name && next.label === row.label && next.feedback === row.feedback;
    }) &&
    before.references.length === after.references.length &&
    before.references.every(
      ([key, error], index) =>
        after.references[index]?.[0] === key && after.references[index]?.[1] === error,
    )
  );
}

// Native Standard Schema duplicates its path-keyed issue map at form and field level; only "" is root.
function isSchemaIssueMap(value: unknown): value is Record<string, unknown[]> {
  if (!isRecord(value)) {
    return false;
  }
  const entries = Object.values(value);
  return (
    entries.length > 0 &&
    entries.every(
      (issues) =>
        Array.isArray(issues) &&
        issues.every((issue: unknown) => isRecord(issue) && typeof issue.message === "string"),
    )
  );
}

// Runtime shape checks let unknown remote/root paths remain feedback rather than unsafe model writes.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
