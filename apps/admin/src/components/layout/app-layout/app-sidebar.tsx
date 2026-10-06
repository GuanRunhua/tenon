import { RiArrowDownSLine, RiCloseLine } from "@remixicon/react";
import { Link, getRouteApi, useMatches, useRouter } from "@tanstack/react-router";
import { m } from "motion/react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { SheetClose } from "#/components/ui/sheet.tsx";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "#/components/ui/sidebar.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { buildNavigation } from "#/lib/utils/navigation.util.ts";
import type { NavItem } from "#/lib/utils/navigation.util.ts";

// 40px rows (44px on touch), centred 40px squares in the icon rail. The label stays in the
// accessibility tree when the rail hides it, so the item keeps its name. Paddings here and below
// allow for the panel's 1px transparent border, which forced-colors mode draws.
const ITEM_CLASS =
  "h-10 gap-3 overflow-visible rounded-lg px-3.5 focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:h-11 aria-[current=page]:font-semibold [&_svg]:text-muted-foreground aria-[current=page]:[&_svg]:text-foreground group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-3! pointer-coarse:group-data-[collapsible=icon]:size-11! pointer-coarse:group-data-[collapsible=icon]:p-3.5!";
const LABEL_CLASS =
  "relative min-w-0 flex-1 truncate transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0 motion-reduce:transition-none";

// The route-driven menu in shadcn's floating sidebar: a drawer below 768px, an icon rail when
// collapsed. The current item is marked by matched route, so a detail page under a menu route
// keeps that item current.
export function AppSidebar() {
  const { t } = useTranslation(["common"]);
  const router = useRouter();
  const { ability } = getRouteApi("/_app").useRouteContext();
  // Revalidation replaces the derived ability; grants stay out of client stores.
  const sections = useMemo(
    () => buildNavigation(Object.values(router.routesById), ability),
    [router, ability],
  );
  // Widened to plain IDs, which menu items carry.
  const matchedIds: readonly string[] = useMatches({
    select: (matches) => matches.map((match) => match.routeId),
  });
  return (
    // The desktop panel starts below the full-width header, which carries the brand.
    <Sidebar
      variant="floating"
      collapsible="icon"
      mobileTitle={t("navigation.main")}
      className="top-(--app-header-bottom) h-auto"
    >
      <DrawerHeader />
      <SidebarContent>
        <nav
          aria-label={t("navigation.main")}
          className="flex flex-col gap-5 px-2.75 pt-3 pb-4 group-data-[collapsible=icon]:gap-2.5 group-data-[collapsible=icon]:px-0"
        >
          {sections.map((section) => (
            <SidebarGroup
              key={section.id}
              className="p-0 group-data-[collapsible=icon]:not-first:border-t group-data-[collapsible=icon]:not-first:pt-2.5"
            >
              {section.title && (
                <SidebarGroupLabel className="h-6.5 px-2.5 text-muted-foreground group-data-[collapsible=icon]:-mt-6.5">
                  {t(section.title)}
                </SidebarGroupLabel>
              )}
              <SidebarMenu className="gap-0.5">
                {section.items.map((item) =>
                  item.children.length > 0 ? (
                    <NavParentItem key={item.id} item={item} matchedIds={matchedIds} />
                  ) : (
                    <NavLinkItem
                      key={item.id}
                      item={item}
                      isCurrent={matchedIds.includes(item.id)}
                    />
                  ),
                )}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>
    </Sidebar>
  );
}

// The modal drawer covers the header, so its first row repeats the brand beside Close. Only this
// row follows the drawer state; collapsing the desktop sidebar does not re-render the menu.
function DrawerHeader() {
  const { t } = useTranslation(["common"]);
  const { isMobile } = useSidebar();
  if (!isMobile) {
    return null;
  }
  return (
    <div className="flex h-14 shrink-0 items-center justify-between gap-2 pr-2 pl-4.75">
      <span className="flex min-w-0 items-center gap-2.5">
        <TenonMark className="size-6 shrink-0 text-brand" />
        <span className="truncate text-base font-semibold tracking-tight">{t("brand.name")}</span>
      </span>
      <SheetClose
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("navigation.closeMenu")}
            className="size-11 focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        <RiCloseLine aria-hidden="true" className="size-4.5" />
      </SheetClose>
    </div>
  );
}

type NavLinkItemProps = { item: NavItem; isCurrent: boolean };

// A top-level page link; the rail shows its name in a tooltip on hover and keyboard focus.
function NavLinkItem({ item, isCurrent }: NavLinkItemProps) {
  const { t } = useTranslation(["common"]);
  const { setOpenMobile } = useSidebar();
  const title = t(item.title);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={title}
        aria-current={isCurrent ? "page" : undefined}
        className={ITEM_CLASS}
        render={
          <Link to={item.to} activeOptions={{ exact: true }} onClick={() => setOpenMobile(false)} />
        }
      >
        {isCurrent && <CurrentMarker />}
        <item.icon aria-hidden="true" className="relative" />
        <span className={LABEL_CLASS}>{title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

type NavParentItemProps = { item: NavItem; matchedIds: readonly string[] };

// An item with sub-items: a disclosure in the expanded sidebar and drawer, a menu that opens to
// the right on hover or activation in the icon rail. It carries the current marker while its
// current sub-item is out of view.
function NavParentItem({ item, matchedIds }: NavParentItemProps) {
  const { t } = useTranslation(["common"]);
  const { state, isMobile, setOpenMobile } = useSidebar();
  const hasCurrent =
    matchedIds.includes(item.id) || item.children.some((child) => matchedIds.includes(child.id));
  const [isOpen, setIsOpen] = useState(hasCurrent);
  // Reveal the sub-items when navigation moves into them, without closing them on the way out.
  const [hasCurrentBefore, setHasCurrentBefore] = useState(hasCurrent);
  if (hasCurrentBefore !== hasCurrent) {
    setHasCurrentBefore(hasCurrent);
    if (hasCurrent) {
      setIsOpen(true);
    }
  }
  const title = t(item.title);
  const content = (
    <>
      <item.icon aria-hidden="true" className="relative" />
      <span className={LABEL_CLASS}>{title}</span>
    </>
  );

  if (state === "collapsed" && !isMobile) {
    return (
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger openOnHover render={<SidebarMenuButton className={ITEM_CLASS} />}>
            {hasCurrent && <CurrentMarker />}
            {content}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="right"
            align="start"
            sideOffset={8}
            className="w-auto min-w-44"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>{title}</DropdownMenuLabel>
              {item.children.map((child) => (
                <DropdownMenuItem
                  key={child.id}
                  aria-current={matchedIds.includes(child.id) ? "page" : undefined}
                  className="min-h-9 aria-[current=page]:font-semibold pointer-coarse:min-h-11"
                  render={<Link to={child.to} activeOptions={{ exact: true }} />}
                >
                  {t(child.title)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type="button"
        aria-expanded={isOpen}
        className={ITEM_CLASS}
        onClick={() => setIsOpen(!isOpen)}
      >
        {hasCurrent && !isOpen && <CurrentMarker />}
        {content}
        <RiArrowDownSLine
          aria-hidden="true"
          className={cn(
            "relative transition-transform duration-200 motion-reduce:transition-none",
            isOpen && "rotate-180",
          )}
        />
      </SidebarMenuButton>
      {isOpen && (
        <SidebarMenuSub className="mx-0 ml-5 gap-0.5 py-0.5 pr-0 pl-2">
          {item.children.map((child) => {
            const isCurrent = matchedIds.includes(child.id);
            return (
              <SidebarMenuSubItem key={child.id}>
                <SidebarMenuSubButton
                  aria-current={isCurrent ? "page" : undefined}
                  className="relative h-9 overflow-visible rounded-lg px-3 ring-ring focus-visible:ring-2 aria-[current=page]:font-semibold pointer-coarse:h-11"
                  render={
                    <Link
                      to={child.to}
                      activeOptions={{ exact: true }}
                      onClick={() => setOpenMobile(false)}
                    />
                  }
                >
                  {isCurrent && <CurrentMarker />}
                  <span className="relative">{t(child.title)}</span>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            );
          })}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
}

// The current item's neutral fill with a short brand bar. One shared layout ID lets it slide to
// the next current item; `MotionConfig` in the app layout makes it jump when motion is reduced.
function CurrentMarker() {
  return (
    <m.span
      layoutId="nav-current"
      transition={{ type: "spring", stiffness: 520, damping: 42 }}
      aria-hidden="true"
      className="absolute inset-0 rounded-lg bg-muted before:absolute before:top-1/2 before:left-1.25 before:h-4 before:w-0.75 before:-translate-y-1/2 before:rounded-full before:bg-brand group-data-[collapsible=icon]:before:left-0.5"
    />
  );
}
