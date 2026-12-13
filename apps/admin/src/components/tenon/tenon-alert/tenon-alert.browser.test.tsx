import { RiMailSendLine } from "@remixicon/react";
import { useRef, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { Button } from "#/components/ui/button.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { TenonConfigInput } from "#/lib/types/tenon-config.types.ts";
import { setReducedMotion } from "#test/emulated-media.ts";
import {
  measureActionLayout,
  mount,
  restoreRootAttributes,
  saveRootAttributes,
} from "#test/tenon-alert.tsx";

import { TenonAlert } from "./tenon-alert.tsx";

beforeEach(saveRootAttributes);
afterEach(restoreRootAttributes);

it("renders all statuses as ordinary non-heading content with native attributes and decorative icons", async () => {
  const statuses = ["success", "info", "warning", "error"] as const;
  expect(statuses).toHaveLength(4);
  const screen = await mount(
    <>
      {statuses.map((status) => (
        <TenonAlert key={status} status={status} title={status} description="Details" />
      ))}
      <TenonAlert
        id="native-alert"
        className="native-class"
        role="note"
        aria-label="Owner note"
        title="Native attributes"
      />
      <TenonAlert title="Default info" />
    </>,
  );
  const alerts = Array.from(screen.container.querySelectorAll<HTMLElement>('[data-slot="alert"]'));
  expect(alerts.slice(0, 4).map((alert) => alert.dataset.status)).toStrictEqual([...statuses]);
  expect(
    alerts.slice(0, 4).every((alert) => alert.querySelector('svg[aria-hidden="true"]') !== null),
  ).toBe(true);
  expect(
    screen.container.querySelector('[role="alert"], [aria-live], h1, h2, h3, h4, h5, h6'),
  ).toBeNull();
  expect(screen.container.querySelectorAll("button")).toHaveLength(0);
  await expect
    .element(screen.getByRole("note", { name: "Owner note" }))
    .toHaveAttribute("id", "native-alert");
  await expect
    .element(screen.getByRole("note", { name: "Owner note" }))
    .toHaveClass("native-class");
  expect(alerts.at(-1)?.dataset.status).toBe("info");
});

it("changes only the configured visual feature while retaining mounted draft, focus and explicit icons", async () => {
  const i18n = createI18n();
  function Business() {
    return (
      <>
        {(["success", "info", "warning", "error"] as const).map((status) => (
          <TenonAlert key={status} status={status} title={status} description="Details" />
        ))}
        <TenonAlert title="Custom" icon={RiMailSendLine} />
        <TenonAlert title="Hidden" icon={false} />
        <input aria-label="Draft" />
      </>
    );
  }
  // Every flag starts on, so turning each one off proves its own change.
  const tree = (alert: NonNullable<TenonConfigInput["components"]>["alert"]) => (
    <I18nextProvider i18n={i18n}>
      <TenonConfigProvider
        config={{
          tokens: { colors: { error: "#000000" } },
          components: {
            alert: {
              isIconFilled: true,
              isSurfaceEmphasized: true,
              isTitleColored: true,
              ...alert,
            },
          },
        }}
      >
        <Business />
      </TenonConfigProvider>
    </I18nextProvider>
  );
  const screen = await render(tree({}));
  const draft = screen.getByRole("textbox", { name: "Draft" });
  await userEvent.fill(draft, "Unsaved draft");
  const read = () =>
    Array.from(screen.container.querySelectorAll<HTMLElement>('[data-slot="alert"]'), (alert) => ({
      background: getComputedStyle(alert).backgroundColor,
      border: getComputedStyle(alert).borderColor,
      title: getComputedStyle(alert.querySelector('[data-slot="alert-title"]') ?? alert).color,
      icon: alert.querySelector("svg path")?.getAttribute("d"),
    }));
  const initial = read();
  expect(initial[0]?.background).not.toBe("rgba(0, 0, 0, 0)");
  const keys = ["isIconFilled", "isSurfaceEmphasized", "isTitleColored"] as const;
  const changes = {
    isIconFilled: ["icon"],
    isSurfaceEmphasized: ["background", "border"],
    isTitleColored: ["title"],
  } as const;
  expect(keys).toHaveLength(3);
  for (const key of keys) {
    await screen.rerender(tree({ [key]: false }));
    await expect.element(draft).toHaveValue("Unsaved draft");
    await expect.element(draft).toHaveFocus();
    const current = read();
    for (const [index, before] of initial.slice(0, 4).entries()) {
      const after = current[index];
      for (const feature of ["background", "border", "title", "icon"] as const) {
        expect(after?.[feature] === before[feature]).toBe(
          !changes[key].some((changed) => changed === feature),
        );
      }
    }
    expect(current[4]?.icon).toBe(initial[4]?.icon);
    expect(current[5]?.icon).toBeUndefined();
    expect(screen.container.querySelector('[role="alert"], [aria-live]')).toBeNull();
  }
});

it("shows the standard tier border by default, keeps the box without it and titles in the foreground colour", async () => {
  const screen = await mount(
    <TenonConfigProvider config={{}}>
      <div className="grid w-80 gap-4">
        <TenonAlert status="error" title="Bordered" description="Details" />
        <TenonAlert status="error" title="Borderless" description="Details" bordered={false} />
        <span data-probe="surface" style={{ color: "var(--tn-error-surface)" }} />
        <span data-probe="border" style={{ color: "var(--tn-error-border)" }} />
        <span data-probe="foreground" style={{ color: "var(--foreground)" }} />
      </div>
    </TenonConfigProvider>,
  );
  const probe = (name: string) =>
    getComputedStyle(screen.container.querySelector(`[data-probe="${name}"]`) ?? document.body)
      .color;
  const [bordered, borderless] = Array.from(
    screen.container.querySelectorAll<HTMLElement>('[data-slot="alert"]'),
  );
  if (!bordered || !borderless) {
    throw new Error("Both alerts must render");
  }
  expect(getComputedStyle(bordered).backgroundColor).toBe(probe("surface"));
  expect(getComputedStyle(bordered).borderTopColor).toBe(probe("border"));
  expect(getComputedStyle(borderless).backgroundColor).toBe(probe("surface"));
  expect(getComputedStyle(borderless).borderTopColor).toBe("rgba(0, 0, 0, 0)");
  expect(getComputedStyle(borderless).borderTopWidth).toBe("1px");
  expect(borderless.getBoundingClientRect().height).toBe(bordered.getBoundingClientRect().height);
  const title = bordered.querySelector('[data-slot="alert-title"]') ?? bordered;
  expect(getComputedStyle(title).color).toBe(probe("foreground"));
});

it("puts the icon and Close on the title's first line and weights the title by its details", async () => {
  const screen = await mount(
    <div className="grid w-60 gap-4">
      <TenonAlert title="Title only" />
      <TenonAlert
        title="A title-only notice long enough to wrap onto a second line"
        onClose={() => {}}
      />
      <TenonAlert
        title="With actions"
        actions={
          <Button type="button" variant="outline">
            Act
          </Button>
        }
      />
      <TenonAlert title="With details" description="Details" onClose={() => {}} />
    </div>,
  );
  const alerts = Array.from(screen.container.querySelectorAll<HTMLElement>('[data-slot="alert"]'));
  expect(alerts).toHaveLength(4);
  const firstLineOf = (alert: Element | null) => {
    const title = alert?.querySelector('[data-slot="alert-title"]');
    if (!(title instanceof HTMLElement)) {
      throw new Error("The alert must render a title");
    }
    return (
      title.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(title).lineHeight) / 2
    );
  };
  const centreOf = (element: Element) => {
    const box = element.getBoundingClientRect();
    return box.top + box.height / 2;
  };
  for (const alert of alerts) {
    const icon = alert.querySelector("svg");
    if (!icon) {
      throw new Error("The alert must render an icon");
    }
    expect(Math.abs(centreOf(icon) - firstLineOf(alert))).toBeLessThanOrEqual(1);
  }
  const closes = Array.from(screen.container.querySelectorAll('button[aria-label="Close"]'));
  expect(closes).toHaveLength(2);
  for (const close of closes) {
    expect(
      Math.abs(centreOf(close) - firstLineOf(close.closest('[data-slot="alert"]'))),
    ).toBeLessThanOrEqual(1);
  }
  const wrapped = alerts[1]?.querySelector('[data-slot="alert-title"]');
  expect(wrapped?.getBoundingClientRect().height).toBeGreaterThan(30);
  const weight = (alert: HTMLElement | undefined) =>
    getComputedStyle(alert?.querySelector('[data-slot="alert-title"]') ?? document.body).fontWeight;
  expect(weight(alerts[0])).toBe("400");
  expect(weight(alerts[2])).toBe("500");
  expect(weight(alerts[3])).toBe("500");
});

it("keeps actions and close notifications caller-owned and localizes the close name", async () => {
  function Owner() {
    const [count, setCount] = useState(0);
    const [closes, setCloses] = useState(0);
    return (
      <TenonAlert
        title={`Actions ${count}; closes ${closes}`}
        onClose={() => setCloses((value) => value + 1)}
        actions={
          <Button type="button" onClick={() => setCount((value) => value + 1)}>
            Act
          </Button>
        }
      />
    );
  }
  const screen = await mount(<Owner />);
  await userEvent.click(screen.getByRole("button", { name: "Act", exact: true }));
  await expect.element(screen.getByText("Actions 1; closes 0")).toBeVisible();
  const close = screen.getByRole("button", { name: "Close", exact: true });
  await expect.element(close).toHaveAttribute("type", "button");
  close.element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(screen.getByText("Actions 1; closes 1")).toBeVisible();
  await expect.element(close).toHaveFocus();
  await screen.unmount();
  const chinese = await mount(<TenonAlert title="提示" onClose={() => {}} />, "zh-CN");
  await expect.element(chinese.getByRole("button", { name: "关闭", exact: true })).toBeVisible();
});

it("lets the owner restore focus after keyboard removal and leaves unrelated focus intact on external removal", async () => {
  function Owner() {
    const [isVisible, setIsVisible] = useState(true);
    const restore = useRef<HTMLButtonElement>(null);
    return (
      <>
        <Button ref={restore} onClick={() => setIsVisible(true)}>
          Restore
        </Button>
        {isVisible && (
          <TenonAlert
            title="Dismissible"
            onClose={() => {
              setIsVisible(false);
              restore.current?.focus();
            }}
          />
        )}
        <input aria-label="Unrelated draft" onChange={() => setIsVisible(false)} />
      </>
    );
  }
  const screen = await mount(<Owner />);
  screen.getByRole("button", { name: "Restore" }).element().focus();
  await userEvent.tab();
  await expect.element(screen.getByRole("button", { name: "Close", exact: true })).toHaveFocus();
  await userEvent.keyboard(" ");
  await expect.element(screen.getByRole("button", { name: "Restore" })).toHaveFocus();
  expect(screen.container.querySelector('[data-slot="alert"]')).toBeNull();
  await userEvent.keyboard("{Enter}");
  await expect.element(screen.getByText("Dismissible")).toBeVisible();
  const draft = screen.getByRole("textbox", { name: "Unrelated draft" });
  await userEvent.fill(draft, "Keep this draft");
  await expect.element(draft).toHaveValue("Keep this draft");
  await expect.element(draft).toHaveFocus();
  expect(screen.container.querySelector('[data-slot="alert"]')).toBeNull();
});

it("puts actions in the title row from a 30rem content width and below the text when narrower", async () => {
  await page.viewport(1024, 800);
  const screen = await mount(
    // Border and padding add 22px to the alert's 480px content box.
    <div style={{ width: 502 }}>
      <TenonAlert
        title="Devices could not be refreshed."
        description="Error 10003"
        onClose={() => {}}
        actions={
          <Button type="button" variant="outline" size="sm">
            Try again
          </Button>
        }
      />
    </div>,
  );
  const alert = screen.container.querySelector<HTMLElement>('[data-slot="alert"]');
  const frame = alert?.parentElement;
  if (!alert || !frame) {
    throw new Error("The alert must render");
  }
  const row = measureActionLayout(alert);
  expect(row.action.height).toBe(28);
  expect(Math.abs(row.action.top + row.action.height / 2 - row.firstLine)).toBeLessThanOrEqual(1);
  expect(Math.abs(row.action.top - row.alert.top - 9)).toBeLessThanOrEqual(1);
  expect(row.action.left).toBeGreaterThanOrEqual(row.title.right);
  expect(row.action.right).toBeLessThanOrEqual(row.close.left);
  // The description stays under the title instead of below the taller action.
  expect(row.description.top - row.title.bottom).toBeLessThanOrEqual(5);

  frame.style.width = "501px";
  const below = measureActionLayout(alert);
  expect(below.action.top).toBeGreaterThan(below.description.bottom);
  expect(Math.abs(below.title.top - below.alert.top - 9)).toBeLessThanOrEqual(1);
});

it("cancels an external unmount during exit without a late callback and retains React callback-ref cleanup", async () => {
  await setReducedMotion("no-preference");
  let closes = 0;
  let cleanups = 0;
  let root: HTMLDivElement | null = null;
  const screen = await mount(
    <TenonAlert
      title="Unmounted notice"
      ref={(node) => {
        root = node;
        return () => {
          root = null;
          cleanups += 1;
        };
      }}
      onClose={() => {
        closes += 1;
      }}
    />,
  );
  const alert = screen.container.querySelector<HTMLElement>('[data-slot="alert"]');
  if (!alert) {
    throw new Error("Expected the mounted Alert");
  }
  expect(root).toBe(alert);
  document.addEventListener(
    "click",
    () => alert.getAnimations().forEach((animation) => animation.pause()),
    { once: true },
  );
  const close = screen.getByRole("button", { name: "Close", exact: true });
  await userEvent.click(close);
  const animation = alert.getAnimations()[0];
  if (!animation) {
    throw new Error("Expected a running Alert exit animation");
  }
  const completion = animation.finished.then(
    () => "finished",
    () => "cancelled",
  );
  await screen.unmount();
  expect(await completion).toBe("cancelled");
  await userEvent.hover(document.body);
  expect(closes).toBe(0);
  expect(cleanups).toBe(1);
  expect(root).toBeNull();
});

it("completes normal-motion exit once, ignores repeat activation, and accepts a later close", async () => {
  await setReducedMotion("no-preference");
  let closes = 0;
  const screen = await mount(
    <TenonAlert
      title="Retained notice"
      description="Details"
      onClose={() => {
        closes += 1;
      }}
    />,
  );
  const alert = screen.container.querySelector<HTMLElement>('[data-slot="alert"]');
  if (!alert) {
    throw new Error("Expected the mounted Alert");
  }
  alert.getAnimations().forEach((animation) => animation.finish());
  const close = screen.getByRole("button", { name: "Close", exact: true });
  document.addEventListener(
    "keydown",
    () => alert.getAnimations().forEach((animation) => animation.pause()),
    { once: true },
  );
  close.element().focus();
  await userEvent.keyboard("{Enter}");
  const animation = alert.getAnimations()[0];
  if (!animation) {
    throw new Error("Expected a running Alert exit animation");
  }
  expect(closes).toBe(0);
  await userEvent.keyboard("{Enter}{Enter}");
  expect(alert.getAnimations()).toStrictEqual([animation]);
  expect(closes).toBe(0);
  animation.finish();
  await expect.poll(() => closes).toBe(1);
  expect(alert.getAnimations()).toHaveLength(0);
  await expect.element(close).toHaveFocus();
  // A retained owner can accept a later distinct close request.
  await userEvent.keyboard("{Enter}");
  alert.getAnimations().forEach((entry) => entry.finish());
  await expect.poll(() => closes).toBe(2);
});

it("does not replay normal-motion entry or disturb focus when content, locale or config change while mounted", async () => {
  await setReducedMotion("no-preference");
  const i18n = createI18n();
  const tree = (title: string, config: TenonConfigInput) => (
    <I18nextProvider i18n={i18n}>
      <TenonConfigProvider config={config}>
        <TenonAlert status="warning" title={title} description="Details" onClose={() => {}} />
        <input aria-label="Draft" />
      </TenonConfigProvider>
    </I18nextProvider>
  );
  const screen = await render(tree("First title", {}));
  const alert = screen.container.querySelector<HTMLElement>('[data-slot="alert"]');
  if (!alert) {
    throw new Error("Expected the mounted Alert");
  }
  alert.getAnimations().forEach((animation) => animation.finish());
  const draft = screen.getByRole("textbox", { name: "Draft" });
  await userEvent.fill(draft, "Unsaved draft");
  await i18n.changeLanguage("zh-CN");
  await expect
    .element(screen.getByRole("button", { name: "关闭", exact: true }))
    .toBeInTheDocument();
  await screen.rerender(
    tree("Second title", {
      themeMode: "dark",
      components: {
        alert: { isIconFilled: false, isSurfaceEmphasized: false, isTitleColored: false },
      },
    }),
  );
  await expect.element(screen.getByText("Second title")).toBeInTheDocument();
  expect(screen.container.querySelector('[data-slot="alert"]')).toBe(alert);
  expect(alert.getAnimations()).toHaveLength(0);
  await expect.element(draft).toHaveValue("Unsaved draft");
  await expect.element(draft).toHaveFocus();
});
