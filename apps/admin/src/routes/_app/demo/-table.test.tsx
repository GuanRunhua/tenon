import { expect, it } from "vite-plus/test";

import enCommon from "#/locales/en/common.json";
import enDemo from "#/locales/en/demo.json";
import zhCommon from "#/locales/zh-cn/common.json";
import zhDemo from "#/locales/zh-cn/demo.json";
import { getRouter } from "#/router.tsx";

import { Route } from "./table.tsx";

it("registers the actual Table Demo after Tree with its declared namespace and URL schema", () => {
  expect(Route.options.staticData).toMatchObject({
    title: "navigation.tableDemo",
    ns: ["demo"],
    nav: { group: "demo", order: 3 },
  });
  expect(Route.options.validateSearch).toBeDefined();
  const router = getRouter();
  try {
    expect(Route.fullPath).toBe("/demo/table");
  } finally {
    router.history?.destroy();
    router.options.context.queryClient.clear();
  }
});

it("supplies bilingual navigation and every approved view/outcome/policy label", () => {
  expect(enCommon.navigation.tableDemo).toBe("Editable table");
  expect(zhCommon.navigation.tableDemo).toBe("可编辑表格");
  expect(Object.keys(enDemo.tableDemo.views)).toStrictEqual(["row", "external", "multiple"]);
  expect(Object.keys(zhDemo.tableDemo.views)).toStrictEqual(Object.keys(enDemo.tableDemo.views));
  expect(Object.keys(zhDemo.tableDemo.results)).toStrictEqual(
    Object.keys(enDemo.tableDemo.results),
  );
  expect(Object.keys(zhDemo.tableDemo.policies)).toStrictEqual(["allow", "wait", "deny"]);
});
