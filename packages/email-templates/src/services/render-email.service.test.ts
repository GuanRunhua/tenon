import { readdir, readFile } from "node:fs/promises";

import { createElement } from "react";
import { render, toPlainText } from "react-email";
import { expect, it } from "vite-plus/test";

import { emailTemplateDefinitions } from "#/constants/email-template-definitions.constants.ts";
import { emailTemplates } from "#/constants/email-templates.constants.ts";
import type { Locale } from "@tenon/contracts/schemas";

import { renderEmail } from "./render-email.service.ts";

const KEYS = [
  "auth.password-reset",
  "auth.two-factor-code",
  "user.welcome",
  "user.password-reset",
  "email.test",
] as const;
// The variables each template shows in its HTML and plain text.
const VARIABLE_NAMES: Record<
  (typeof KEYS)[number],
  readonly ("code" | "url" | "sentAt" | "senderName")[]
> = {
  "auth.password-reset": ["url"],
  "auth.two-factor-code": ["code"],
  "user.welcome": ["url"],
  "user.password-reset": ["url"],
  "email.test": ["sentAt", "senderName"],
};

it("uses bounded group.name keys for every registered template", () => {
  Object.keys(emailTemplates).forEach((key) => {
    expect(key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*\.[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(key.length).toBeLessThanOrEqual(64);
  });
});

for (const key of KEYS) {
  for (const locale of ["en", "zh-CN"] as const) {
    it(`renders ${key} in ${locale} like its React template with resolved content under 90 KB`, async () => {
      const variables = {
        code: "012345",
        url: `https://example.com/reset-password?token=${"x".repeat(512)}&callbackURL=%2Fsign-in&label="Tenon's account"`,
        sentAt: "2026-11-17 09:30 UTC",
        senderName: `Ada "O'Brien" <Ops> & Co`,
      };
      const input = { ...variables, locale, assetBaseUrl: "https://example.com" };
      const output = renderEmail(key, input);
      const definition = emailTemplateDefinitions[key];
      const html = await render(
        createElement<{
          locale: Locale;
          assetBaseUrl: string;
          url: string;
          code: string;
          sentAt: string;
          senderName: string;
        }>(definition.component, input),
      );
      expect(output).toStrictEqual({
        subject: definition.copy[locale].subject,
        html,
        text: toPlainText(html),
      });
      expect(Buffer.byteLength(output.html, "utf8")).toBeLessThan(90 * 1024);
      expect(output.html).toMatch(new RegExp(`<body[^>]*lang="${locale}"`));
      expect(output.html).not.toMatch(/\{\{\w+\}\}/);
      expect(output.text).not.toMatch(/\{\{\w+\}\}/);
      for (const name of VARIABLE_NAMES[key]) {
        const value = variables[name];
        expect(output.html).toContain(
          value
            .replaceAll("&", "&amp;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#x27;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;"),
        );
        expect(output.text).toContain(value);
      }
    });
  }
}

it("includes the action URL only once in plain text", () => {
  const url = "https://example.com/reset-password?token=plain-text-check";
  for (const key of ["auth.password-reset", "user.welcome", "user.password-reset"] as const) {
    for (const locale of ["en", "zh-CN"] as const) {
      const { text } = renderEmail(key, { locale, assetBaseUrl: "https://example.com", url });
      expect(text.split(url)).toHaveLength(2);
    }
  }
});

it("packs no React authoring imports into JavaScript or declarations", async () => {
  const files = await readdir("dist", { recursive: true });
  for (const file of files.filter((name) => /\.(?:[cm]?js|d\.[cm]?ts)$/.test(name))) {
    const source = await readFile(`dist/${file}`, "utf8");
    expect(source).not.toMatch(
      /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["'](?:react(?:-dom|-email)?(?:\/[^"']*)?|@react-email\/ui(?:\/[^"']*)?)["']/,
    );
    expect(source).not.toMatch(/Symbol\.for\(["']react\.|react\.production/);
  }
});
