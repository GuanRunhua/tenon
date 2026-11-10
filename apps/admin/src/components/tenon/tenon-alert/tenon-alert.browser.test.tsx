import { RiMailSendLine } from "@remixicon/react";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { Button } from "#/components/ui/button.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { TenonConfigInput } from "#/lib/types/tenon-config.types.ts";

import { TenonAlert } from "./tenon-alert.tsx";

let attributes: { name: string; value: string }[] = [];
beforeEach(() => {
  attributes = Array.from(document.documentElement.attributes, ({ name, value }) => ({
    name,
    value,
  }));
});
afterEach(async () => {
  for (const attribute of Array.from(document.documentElement.attributes)) {
    document.documentElement.removeAttribute(attribute.name);
  }
  for (const attribute of attributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value);
  }
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

async function mount(children: ReactNode, language = "en") {
  const i18n = createI18n();
  await i18n.changeLanguage(language);
  return render(<I18nextProvider i18n={i18n}>{children}</I18nextProvider>);
}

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
  const tree = (config: TenonConfigInput) => (
    <I18nextProvider i18n={i18n}>
      <TenonConfigProvider config={{ tokens: { colors: { error: "#000000" } }, ...config }}>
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
    await screen.rerender(tree({ components: { alert: { [key]: false } } }));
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

it("reserves a separate close column for 44px coarse targets and wraps long content and caller-sized actions", async () => {
  await page.viewport(320, 800);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const screen = await mount(
    <TenonConfigProvider config={{ tokens: { typography: { rootFontSizePx: 14 } } }}>
      <div style={{ width: 280 }}>
        <TenonAlert
          title="A long title for a narrow notice"
          description="example-reference-0123456789abcdefghijklmnopqrstuvwxyz0123456789"
          onClose={() => {}}
          actions={
            <Button type="button" className="h-auto max-w-full whitespace-normal">
              A longer action label that the owner allows to wrap across several lines
            </Button>
          }
        />
      </div>
    </TenonConfigProvider>,
  );
  const close = screen
    .getByRole("button", { name: "Close", exact: true })
    .element()
    .getBoundingClientRect();
  const title = screen
    .getByText("A long title for a narrow notice")
    .element()
    .getBoundingClientRect();
  const action = screen
    .getByRole("button", { name: /A longer action/ })
    .element()
    .getBoundingClientRect();
  expect(close.width).toBeGreaterThanOrEqual(44);
  expect(close.height).toBeGreaterThanOrEqual(44);
  expect(title.right).toBeLessThanOrEqual(close.left);
  expect(action.top).toBeGreaterThan(title.bottom);
  const alert = screen.container.querySelector<HTMLElement>('[data-slot="alert"]');
  expect(alert).not.toBeNull();
  expect(alert?.scrollWidth).toBeLessThanOrEqual(alert?.clientWidth ?? 0);
});
