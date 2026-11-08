export default {
  rules: {
    "no-renamed-import": {
      meta: {
        type: "suggestion",
        schema: [],
        messages: {
          renamed:
            "Import '{{imported}}' by its exported name; rename it only when that name collides with another binding in this file.",
        },
      },
      // docs/conventions.md: imports keep their exported names; a rename is the last resort for a
      // collision. Any other use of the exported name in the file, a declaration, another import or
      // a global the file reads, counts as that collision.
      create(context) {
        const renamed = [];
        const used = new Set();
        function record(node) {
          if (!isNonBindingName(node)) {
            used.add(node.name);
          }
        }
        return {
          ImportSpecifier(node) {
            const imported = node.imported;
            if (imported.type === "Identifier" && imported.name !== node.local.name) {
              renamed.push({ node, name: imported.name });
            }
          },
          Identifier(node) {
            if (node.parent?.type === "ImportSpecifier" && node.parent.imported === node) {
              return;
            }
            record(node);
          },
          JSXIdentifier: record,
          "Program:exit"() {
            for (const { node, name } of renamed) {
              if (!used.has(name)) {
                context.report({ node, messageId: "renamed", data: { imported: name } });
              }
            }
          },
        };
      },
    },
  },
};

// Names that sit beside a node without naming a binding: object and class keys, member properties,
// JSX attribute names and type member keys.
function isNonBindingName(node) {
  const parent = node.parent;
  if (!parent) {
    return false;
  }
  switch (parent.type) {
    case "Property":
    case "PropertyDefinition":
    case "MethodDefinition":
    case "TSPropertySignature":
    case "TSMethodSignature":
      return parent.key === node && !parent.computed;
    case "MemberExpression":
      return parent.property === node && !parent.computed;
    case "JSXAttribute":
      return parent.name === node;
    default:
      return false;
  }
}
