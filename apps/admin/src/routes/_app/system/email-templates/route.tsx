import { RiMailSettingsLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { requirePermission } from "#/routes/_app/-utils/require-permission.util.ts";
import { PERMISSION } from "@tenon/contracts/permissions";

// The menu item, title and access of the template list and each template's page; its crumb links
// the list from a template's page.
export const Route = createFileRoute("/_app/system/email-templates")({
  beforeLoad: ({ context }) => requirePermission(context, PERMISSION.EMAIL.READ),
  staticData: {
    title: "navigation.emailTemplates",
    ns: ["email"],
    nav: {
      icon: RiMailSettingsLine,
      group: "system",
      order: 3,
      permission: PERMISSION.EMAIL.READ,
    },
  },
});
