import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";

import { createElement } from "react";
import { render, toPlainText } from "react-email";
import { z } from "zod";

import { emailTemplateDefinitions } from "#/constants/email-template-definitions.constants.ts";
import { localeSchema } from "@tenon/contracts/schemas";
import type { Locale } from "@tenon/contracts/schemas";

const definitions = await Promise.all(
  Object.entries(emailTemplateDefinitions).map(async ([key, definition]) => {
    const content = Object.fromEntries(
      await Promise.all(
        localeSchema.options.toSorted().map(async (locale) => {
          // These placeholders cover every template variable; the render test fails when one is missing.
          const html = await render(
            createElement<{
              locale: Locale;
              assetBaseUrl: string;
              url: string;
              code: string;
              sentAt: string;
              senderName: string;
            }>(definition.component, {
              locale,
              assetBaseUrl: "{{assetBaseUrl}}",
              url: "{{url}}",
              code: "{{code}}",
              sentAt: "{{sentAt}}",
              senderName: "{{senderName}}",
            }),
          );
          return [
            locale,
            { subject: definition.copy[locale].subject, html, text: toPlainText(html) },
          ];
        }),
      ),
    );
    const jsonSchema = z.toJSONSchema(definition.variables);
    const hashFormat = 1;
    const contentHash = createHash("sha256")
      .update(JSON.stringify({ hashFormat, key, jsonSchema, content }))
      .digest("hex");
    const {
      locale: _locale,
      assetBaseUrl: _assetBaseUrl,
      ...sample
    } = definition.component.PreviewProps;
    return [key, { contentHash, hashFormat, content, jsonSchema, sample }];
  }),
);
const entries = definitions
  .map(([key, metadata]) => `${JSON.stringify(key)}: ${JSON.stringify(metadata)}`)
  .join(",\n");
await writeFile(
  ".staging/email-data.constants.ts",
  `export const emailTemplateData = {\n${entries}\n} as const;\n`,
);
