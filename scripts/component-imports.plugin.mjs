import { dirname, matchesGlob, relative, resolve, sep } from "node:path";

export default {
  rules: {
    "relative-imports": {
      meta: {
        type: "problem",
        schema: [{ type: "array", items: { type: "string" } }],
        messages: {
          outsideComponent:
            "Keep relative imports inside the owning component; use #/ across modules and package exports across workspaces.",
          restrictedImport: "'{{specifier}}' is restricted in Admin components.",
        },
      },
      // A composite and its private descendants share one import boundary.
      create(context) {
        const filename = context.filename;
        const match = filename
          .replaceAll("\\", "/")
          .match(
            /^(.*\/apps\/admin\/src\/(?:components\/[^/]+\/[^/]+|routes\/.*?\/-components\/[^/]+))\//,
          );
        const componentRoot = match?.[1];
        if (!componentRoot) {
          return {};
        }
        const restrictedImports = context.options?.[0] ?? [];

        // Static templates and TS import-equals carry the same paths as quoted ESM specifiers.
        function checkImport(node) {
          const source = node.source ?? node.moduleReference?.expression;
          let specifier;
          if (typeof source?.value === "string") {
            specifier = source.value;
          } else if (source?.type === "TemplateLiteral" && source.expressions.length === 0) {
            specifier = source.quasis[0]?.value.cooked;
          }
          if (typeof specifier !== "string") {
            return;
          }
          // Reuse the owner's existing patterns; the native rule misses literal template imports.
          if (restrictedImports.some((pattern) => matchesGlob(specifier, pattern))) {
            context.report({ node: source, messageId: "restrictedImport", data: { specifier } });
            return;
          }
          if (!specifier.startsWith(".")) {
            return;
          }
          // Resolve dot segments so an internal-looking path cannot escape through ./../.
          const target = relative(componentRoot, resolve(dirname(filename), specifier));
          if (target === ".." || target.startsWith(`..${sep}`)) {
            context.report({ node: source, messageId: "outsideComponent" });
          }
        }

        return {
          ImportDeclaration: checkImport,
          ExportNamedDeclaration: checkImport,
          ExportAllDeclaration: checkImport,
          ImportExpression: checkImport,
          TSImportEqualsDeclaration: checkImport,
        };
      },
    },
  },
};
