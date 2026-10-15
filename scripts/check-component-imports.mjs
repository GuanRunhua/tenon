import assert from "node:assert/strict";
import { resolve } from "node:path";

import componentImportsPlugin from "./component-imports.plugin.mjs";

const TABLE_COMPONENT =
  "apps/admin/src/routes/_app/-components/tenon-table/components/data-table/data-table.tsx";
const cases = [
  [TABLE_COMPONENT, "../../types/tenon-table.types.ts", 0],
  [TABLE_COMPONENT, "../keyword-search/keyword-search.tsx", 0],
  [TABLE_COMPONENT, "./data-table.test.tsx", 0],
  [TABLE_COMPONENT, "../../../row-actions-menu/row-actions-menu.tsx", 1],
  [TABLE_COMPONENT, "./../../../row-actions-menu/row-actions-menu.tsx", 1],
  [TABLE_COMPONENT, "../../../../../../../../packages/contracts/src/index.ts", 1],
  [TABLE_COMPONENT, "../../../../../../../api/src/app.ts", 1],
  [TABLE_COMPONENT, "#/lib/instances/orpc.instance.ts", 0],
  [TABLE_COMPONENT, "@tenon/contracts", 0],
  [
    "apps/admin/src/components/layout/app-layout/components/sidebar/sidebar.tsx",
    "../../app-layout.tsx",
    0,
  ],
  [
    "apps/admin/src/components/layout/app-layout/components/sidebar/sidebar.tsx",
    "../../../page-container/page-container.tsx",
    1,
  ],
  [
    "apps/admin/src/routes/_app/(system)/users/-components/user-table/types/user-table.types.ts",
    "../user-table.tsx",
    0,
  ],
];

// Exercise the actual plugin contract across ESM and TypeScript static import forms.
for (const [filename, specifier, expectedReports] of cases) {
  const forms = [
    { kind: "ImportDeclaration", node: { source: { value: specifier } } },
    { kind: "ExportNamedDeclaration", node: { source: { value: specifier } } },
    { kind: "ExportAllDeclaration", node: { source: { value: specifier } } },
    { kind: "ImportExpression", node: { source: { value: specifier } } },
    {
      kind: "ImportExpression",
      node: {
        source: {
          type: "TemplateLiteral",
          expressions: [],
          quasis: [{ value: { cooked: specifier, raw: specifier } }],
        },
      },
    },
    {
      kind: "TSImportEqualsDeclaration",
      node: {
        moduleReference: {
          type: "TSExternalModuleReference",
          expression: { value: specifier },
        },
      },
    },
  ];
  assert.equal(forms.length, 6);
  for (const { kind, node } of forms) {
    const reports = [];
    const visitor = componentImportsPlugin.rules["relative-imports"].create({
      filename: resolve(filename),
      report: (report) => reports.push(report),
    });
    visitor[kind]?.(node);
    assert.equal(reports.length, expectedReports, `${kind}: ${filename} -> ${specifier}`);
    if (expectedReports) {
      assert.equal(reports[0].messageId, "outsideComponent");
    }
  }
}

const packageCases = [
  ["fixture-server", 1],
  ["fixture-server/handler", 1],
  ["@tenon/contracts", 0],
];
assert.equal(packageCases.length, 3);
// Rule options preserve the owner's package patterns for statically known template imports.
for (const [specifier, expectedReports] of packageCases) {
  const reports = [];
  const visitor = componentImportsPlugin.rules["relative-imports"].create({
    filename: resolve(TABLE_COMPONENT),
    options: [["fixture-server", "fixture-server/**"]],
    report: (report) => reports.push(report),
  });
  visitor.ImportExpression({
    source: {
      type: "TemplateLiteral",
      expressions: [],
      quasis: [{ value: { cooked: specifier, raw: specifier } }],
    },
  });
  assert.equal(reports.length, expectedReports, specifier);
  if (expectedReports) {
    assert.equal(reports[0].messageId, "restrictedImport");
  }
}

const computedReports = [];
const computedVisitor = componentImportsPlugin.rules["relative-imports"].create({
  filename: resolve(TABLE_COMPONENT),
  options: [["fixture-server", "fixture-server/**"]],
  report: (report) => computedReports.push(report),
});
computedVisitor.ImportExpression({
  source: {
    type: "TemplateLiteral",
    expressions: [{ type: "Identifier", name: "moduleName" }],
    quasis: [{ value: { cooked: "", raw: "" } }, { value: { cooked: "", raw: "" } }],
  },
});
assert.equal(computedReports.length, 0);

console.log(
  `Component import boundaries passed (${cases.length} paths × 6 import forms; 4 package cases).`,
);
