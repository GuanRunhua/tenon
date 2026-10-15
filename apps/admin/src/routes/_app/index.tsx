import { RiHome5Line } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";

export const Route = createFileRoute("/_app/")({
  staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "home", order: 0 } },
  component: HomePage,
});

// A greeting only, until landing pages follow the account's permissions.
function HomePage() {
  const { t } = useTranslation();
  const { me } = Route.useRouteContext();
  const { account } = useCurrentAccount();
  return <PageContainer header={{ title: t("home.welcome", { name: (account ?? me).name }) }} />;
}
