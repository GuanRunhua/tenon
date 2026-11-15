import { RiUserLine, RiLogoutBoxRLine } from "@remixicon/react";
import { Link, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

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
import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { useSignOut } from "#/lib/apis/auth/sign-out.api.ts";
import { message } from "#/lib/instances/message.instance.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

// The signed-in account and sign-out. An acknowledged sign-out loads sign-in as a new page and never
// repeats. Without drafts kept in page tabs, the menu stays open while signing out, so a failure
// shows beside the action. With them, the menu closes and sign-out asks first, since they end with
// it, so a failure also shows as a global error message; reopening the menu still shows it there.
export function AccountMenu() {
  const { t } = useTranslation(["common"]);
  const initialAccount = useRouteContext({ from: "/_app", select: (context) => context.me });
  const { account } = useCurrentAccount();
  const me = account ?? initialAccount;
  const signOut = useSignOut();
  const tabs = usePageTabsStore();
  const [isOpen, setIsOpen] = useState(false);
  const errorMessage = signOut.isError ? getErrorMessage(signOut.error, t, "write") : undefined;
  async function confirmSignOut() {
    const isPrompted = tabs.getState().draftPaths.length > 0;
    if (isPrompted) {
      setIsOpen(false);
    }
    if (!(await tabs.getState().confirmSignOut())) {
      return;
    }
    signOut.mutate(undefined, {
      onError: (error) => {
        const text = isPrompted ? getErrorMessage(error, t, "write") : undefined;
        if (text) {
          message.error(text);
        }
      },
    });
  }
  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger
        aria-label={t("account.menu")}
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 rounded-full data-popup-open:bg-muted pointer-coarse:size-11"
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
      <DropdownMenuContent
        align="end"
        className="w-auto max-w-72 min-w-56"
        // The sign-out prompt owns focus while it mounts; the menu returns it otherwise.
        finalFocus={() => !tabs.getState().isConfirming()}
      >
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
          <DropdownMenuItem
            closeOnClick={false}
            disabled={signOut.isPending || signOut.isSuccess || isUnconfirmedWrite(signOut.error)}
            className="min-h-9 gap-2.5 px-2 pointer-coarse:min-h-11"
            onClick={() => {
              void confirmSignOut();
            }}
          >
            <RiLogoutBoxRLine aria-hidden="true" className="text-muted-foreground" />
            {t("account.signOut")}
          </DropdownMenuItem>
          {errorMessage && (
            <p role="alert" className="max-w-64 px-2 py-1.5 text-sm text-tn-error-fg">
              {errorMessage}
              <ErrorReference error={signOut.error} />
            </p>
          )}
          {isUnconfirmedWrite(signOut.error) && (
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
