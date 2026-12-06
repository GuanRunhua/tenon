import type { z } from "zod";

import { emailTemplates } from "#/constants/email-templates.constants.ts";
import type { emailTemplateVariablesSchemas } from "#/schemas/email-template-variables.schema.ts";
import type { Locale } from "@tenon/contracts/schemas";

export type CurrentEmailTemplateKey = keyof typeof emailTemplateVariablesSchemas;

export function renderEmail<Key extends CurrentEmailTemplateKey>(
  key: Key,
  input: { locale: Locale; assetBaseUrl: string } & z.infer<
    (typeof emailTemplateVariablesSchemas)[Key]
  >,
): { subject: string; html: string; text: string } {
  const template = emailTemplates[key];
  const variables = template.variables.parse(input);
  const values: Record<string, string> = { ...variables, assetBaseUrl: input.assetBaseUrl };
  const content = template.content[input.locale];
  return {
    subject: content.subject,
    // A single pass never expands placeholder-looking text supplied as a variable.
    html: content.html.replace(/\{\{(\w+)\}\}/g, (_placeholder, name: string) =>
      escapeHtml(`${values[name]}`),
    ),
    text: content.text.replace(/\{\{(\w+)\}\}/g, (_placeholder, name: string) => `${values[name]}`),
  };
}

// The API's template preview uses it too, so a sample reads there as it would in a sent email.
export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;");
}
