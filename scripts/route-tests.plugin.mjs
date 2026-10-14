export default {
  rules: {
    "test-location": {
      meta: {
        type: "problem",
        schema: [],
        messages: {
          ignoredTest:
            "Prefix route tests with '-' or place them inside a '-' directory so TanStack ignores them.",
        },
      },
      create(context) {
        const routePath = context.filename
          .replaceAll("\\", "/")
          .split("/apps/admin/src/routes/")[1];
        if (
          !routePath ||
          !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(routePath) ||
          routePath.split("/").some((segment) => segment.startsWith("-"))
        ) {
          return {};
        }
        return {
          Program(node) {
            context.report({ node, messageId: "ignoredTest" });
          },
        };
      },
    },
  },
};
