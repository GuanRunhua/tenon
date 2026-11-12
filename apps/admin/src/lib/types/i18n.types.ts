import type { FlatNamespace } from "i18next";

import type enAccount from "#/locales/en/account.json";
import type enAuditLog from "#/locales/en/audit-log.json";
import type enAuth from "#/locales/en/auth.json";
import type enCommon from "#/locales/en/common.json";
import type enDemo from "#/locales/en/demo.json";
import type enEmail from "#/locales/en/email.json";
import type enRole from "#/locales/en/role.json";
import type enUser from "#/locales/en/user.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: {
      common: typeof enCommon;
      auth: typeof enAuth;
      account: typeof enAccount;
      user: typeof enUser;
      role: typeof enRole;
      "audit-log": typeof enAuditLog;
      email: typeof enEmail;
      demo: typeof enDemo;
    };
    strictKeyChecks: true;
  }
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    // Namespaces the route's pages translate with; the layouts load them before rendering.
    ns?: readonly FlatNamespace[];
  }
}
