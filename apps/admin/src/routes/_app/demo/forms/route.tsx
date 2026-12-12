import { RiInputField } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/demo/forms")({
  staticData: {
    title: "navigation.formDemo",
    tab: false,
    nav: { icon: RiInputField, group: "demo", order: 0 },
  },
});
