import { RiUserLine, RiLogoutBoxRLine } from "@remixicon/react";
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { CompletedAction } from "#/components/errors/completed-action/completed-action.tsx";
import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import { useSignOut } from "#/lib/apis/auth/sign-out.api.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

// The signed-in account and sign-out. The menu stays open while signing out, so a failure shows
// beside the action; a completed sign-out only retries navigation and never signs out again.
export function AccountMenu() {
  const { t } = useTranslation(["common"]);
  const { me: initialAccount } = useRouteContext({ from: "/_app" });
  const { account } = useCurrentAccount();
  const me = account ?? initialAccount;
  const navigate = useNavigate();
  const [hasCompleted, setHasCompleted] = useState(false);
  // Continue after server acknowledgement without sending another sign-out request.
  async function continueToPage() {
    await navigate({ to: "/sign-in" });
  }
  const signOut = useSignOut({
    onSuccess: async () => {
      setHasCompleted(true);
      await continueToPage();
    },
  });
  const errorMessage =
    !hasCompleted && signOut.isError ? getErrorMessage(signOut.error, t, "write") : undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("account.menu")}
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 rounded-full focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-muted pointer-coarse:size-11"
          />
        }
      >
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-full bg-muted text-sm font-semibold text-foreground"
        >
          {getInitial(me.name, me.email)}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto max-w-72 min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="grid gap-0.5 px-2 pt-2 pb-1.5 text-sm font-normal">
            <span className="truncate font-medium text-foreground">{me.name}</span>
            <span className="truncate">{me.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            render={<Link to="/account" />}
            className="min-h-9 gap-2.5 px-2 pointer-coarse:min-h-11"
          >
            <RiUserLine aria-hidden="true" className="text-muted-foreground" />
            {t("navigation.account")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {hasCompleted ? (
            <div className="p-2">
              <CompletedAction
                isPending={signOut.isPending}
                hasFailed={signOut.isError}
                onContinue={continueToPage}
              />
            </div>
          ) : (
            <DropdownMenuItem
              closeOnClick={false}
              disabled={signOut.isPending || isUnconfirmedWrite(signOut.error)}
              className="min-h-9 gap-2.5 px-2 pointer-coarse:min-h-11"
              onClick={() => signOut.mutate()}
            >
              <RiLogoutBoxRLine aria-hidden="true" className="text-muted-foreground" />
              {t("account.signOut")}
            </DropdownMenuItem>
          )}
          {errorMessage && (
            <p role="alert" className="max-w-64 px-2 py-1.5 text-sm text-destructive">
              {errorMessage}
              <ErrorReference error={signOut.error} />
            </p>
          )}
          {!hasCompleted && isUnconfirmedWrite(signOut.error) && (
            <DropdownMenuItem
              className="min-h-9 px-2 pointer-coarse:min-h-11"
              onClick={() => window.location.reload()}
            >
              {t("navigation.reload")}
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// The avatar shows one character: the name's first, or the email's when the name is empty.
// `Array.from` keeps a character outside the Basic Multilingual Plane whole.
function getInitial(name: string, email: string) {
  return (Array.from(name.trim())[0] ?? Array.from(email)[0] ?? "").toLocaleUpperCase();
}
