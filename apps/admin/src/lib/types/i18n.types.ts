import type { FlatNamespace } from "i18next";

import type enAuth from "#/locales/en/auth.json";
import type enCommon from "#/locales/en/common.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: { common: typeof enCommon; auth: typeof enAuth };
    strictKeyChecks: true;
  }
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    // Namespaces the route's pages translate with; the layouts load them before rendering.
    ns?: readonly FlatNamespace[];
  }
}
