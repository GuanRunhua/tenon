import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PageContainer } from "./page-container.tsx";

const i18n = createI18n();
beforeEach(async () => {
  await page.viewport(1440, 900);
});
afterEach(() => {
  document.documentElement.removeAttribute("style");
});

// Supplies the actual app scroll area and its sizing variables.
function Frame({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <div className="app-frame" data-scroll-mode="content">
        <div className="app-content-column">
          <main id={MAIN_CONTENT_ID} className="app-content-main" style={{ height: 480 }}>
            <div className="app-page-outlet">{children}</div>
          </main>
        </div>
      </div>
    </I18nextProvider>
  );
}

it("renders the title, description and actions on the page, with the body below them", async () => {
  await render(
    <Frame>
      <PageContainer
        header={{
          title: "Users",
          description: "Manage the accounts that can sign in.",
          actions: <button type="button">New user</button>,
        }}
      >
        <section aria-label="User list" />
      </PageContainer>
    </Frame>,
  );
  const heading = page.getByRole("heading", { name: "Users" });
  await expect.element(heading).toBeVisible();
  expect(document.title).toBe("Users · Tenon Admin");
  const description = page.getByText("Manage the accounts that can sign in.");
  const action = page.getByRole("button", { name: "New user" });
  await expect.element(description).toBeVisible();
  await expect.element(action).toBeVisible();
  expect(description.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    heading.element().getBoundingClientRect().bottom,
  );
  expect(action.element().getBoundingClientRect().left).toBeGreaterThan(
    description.element().getBoundingClientRect().right,
  );
  expect(
    page.getByRole("region", { name: "User list" }).element().getBoundingClientRect().top,
  ).toBeGreaterThan(description.element().getBoundingClientRect().bottom);
  expect(page.getByRole("tablist").elements()).toHaveLength(0);
  expect(document.documentElement.style.getPropertyValue("--page-sticky-header-height")).toBe("");
});

it("puts header tags after the plain title on its line, and names the document with the title alone", async () => {
  await render(
    <Frame>
      <PageContainer
        header={{
          title: "Alex Morgan",
          tags: <span>Active</span>,
          description: "alex@example.test",
          actions: <button type="button">Edit</button>,
        }}
      />
    </Frame>,
  );
  const heading = page.getByRole("heading", { name: "Alex Morgan" });
  await expect.element(heading).toBeVisible();
  expect(document.title).toBe("Alex Morgan · Tenon Admin");
  const tag = page.getByText("Active").element().getBoundingClientRect();
  const title = heading.element().getBoundingClientRect();
  expect(tag.left).toBeGreaterThan(title.right);
  expect(tag.top).toBeLessThan(title.bottom);
  expect(
    page.getByText("alex@example.test").element().getBoundingClientRect().top,
  ).toBeGreaterThanOrEqual(title.bottom);
  expect(
    page.getByRole("button", { name: "Edit" }).element().getBoundingClientRect().left,
  ).toBeGreaterThan(tag.right);
});

it("marks a filling page, with or without section tabs, for the stylesheet to size", async () => {
  const props: ComponentProps<typeof PageContainer> = {
    header: { title: "Account" },
    children: <section aria-label="Card" className="min-h-0 grow basis-0" />,
  };
  const screen = await render(
    <Frame>
      <PageContainer {...props} />
    </Frame>,
  );
  const container = page.getByRole("heading", { name: "Account" }).element().parentElement
    ?.parentElement?.parentElement?.parentElement;
  expect(container?.hasAttribute("data-page-fill")).toBe(false);
  await screen.rerender(
    <Frame>
      <PageContainer {...props} content={{ fill: true }} />
    </Frame>,
  );
  expect(page.getByRole("heading", { name: "Account" }).element().closest("[data-page-fill]")).toBe(
    container,
  );
  const main = page.getByRole("main").element().getBoundingClientRect();
  expect(container?.getBoundingClientRect().height).toBeGreaterThanOrEqual(main.height - 1);
  expect(
    page.getByRole("region", { name: "Card" }).element().getBoundingClientRect().height,
  ).toBeGreaterThan(300);
  await screen.rerender(
    <Frame>
      <PageContainer
        {...props}
        content={{ fill: true }}
        tabs={{
          label: "Sections",
          value: "basic",
          onValueChange: () => {},
          items: [{ value: "basic", label: "Basic" }],
        }}
      />
    </Frame>,
  );
  const tabs = page.getByRole("heading", { name: "Account" }).element().closest("[data-page-fill]");
  expect(tabs?.getBoundingClientRect().height).toBeGreaterThanOrEqual(main.height - 1);
});

it("replaces the body with a busy skeleton card while the title and tabs stay", async () => {
  const props: ComponentProps<typeof PageContainer> = {
    header: { title: "Form demo" },
    tabs: {
      label: "Sections",
      value: "basic",
      onValueChange: () => {},
      items: ["foundation", "basic", "select", "number"].map((value) => ({ value, label: value })),
    },
    footer: { actions: <button type="button">Save changes</button> },
    children: <p>Loaded body</p>,
  };
  const screen = await render(
    <Frame>
      <PageContainer {...props} />
    </Frame>,
  );
  const status = page.getByRole("status").element();
  expect(status.textContent).toBe("");
  await screen.rerender(
    <Frame>
      <PageContainer {...props} content={{ loading: true }} />
    </Frame>,
  );
  await expect.element(page.getByRole("heading", { name: "Form demo" })).toBeVisible();
  expect(page.getByRole("tab").elements()).toHaveLength(4);
  expect(page.getByText("Loaded body").elements()).toHaveLength(0);
  // Skeletons have no accessible roles; the busy marker is consumed by assistive technology.
  expect(
    document.querySelector('[aria-busy="true"]')?.querySelectorAll('[data-slot="skeleton"]'),
  ).toHaveLength(8);
  expect(page.getByRole("status").element()).toBe(status);
  await expect.element(page.getByRole("status")).toHaveTextContent("Loading…");
  expect(status.getBoundingClientRect().width).toBe(1);
  const save = page.getByRole("button", { name: "Save changes", includeHidden: true });
  save.element().focus();
  expect(document.activeElement).not.toBe(save.element());
  expect(
    page
      .getByRole("button", { name: "Save changes", includeHidden: true })
      .element()
      .closest("[inert]"),
  ).not.toBeNull();
  await screen.rerender(
    <Frame>
      <PageContainer {...props} content={{ loading: false }} />
    </Frame>,
  );
  await expect.element(page.getByText("Loaded body")).toBeVisible();
  expect(status.textContent).toBe("");
  await expect.element(page.getByRole("button", { name: "Save changes" })).toBeVisible();
});

it("follows a short body with a sticky footer toolbar and publishes its clearance", async () => {
  const props = {
    header: { title: "Form demo" },
    footer: {
      actions: (
        <>
          <button type="button">Reset</button>
          <button type="button">Save changes</button>
        </>
      ),
    },
    children: <p>Two fields</p>,
  };
  const screen = await render(
    <Frame>
      <PageContainer {...props} />
    </Frame>,
  );
  const bar = page.getByRole("button", { name: "Save changes" }).element().parentElement;
  expect(page.getByText("Two fields").element().parentElement?.nextElementSibling).toBe(bar);
  expect(document.documentElement.style.getPropertyValue("--page-footer-toolbar-height")).toBe(
    `${bar?.getBoundingClientRect().height}px`,
  );
  await screen.rerender(
    <Frame>
      <PageContainer {...props} footer={{ ...props.footer, sticky: false }} />
    </Frame>,
  );
  expect(document.documentElement.style.getPropertyValue("--page-footer-toolbar-height")).toBe("");
  await screen.rerender(
    <Frame>
      <PageContainer {...props} />
    </Frame>,
  );
  expect(document.documentElement.style.getPropertyValue("--page-footer-toolbar-height")).toBe(
    `${bar?.getBoundingClientRect().height}px`,
  );
  await screen.unmount();
  expect(document.documentElement.style.getPropertyValue("--page-footer-toolbar-height")).toBe("");
});

// The app frame without a fixed app footer, which reserves no space under the page.
const FRAME_STYLE: CSSProperties & Record<`--${string}`, string> = {
  "--app-footer-reserve": "0px",
};

function FormPage({ bodyHeight, sticky = true }: { bodyHeight: number; sticky?: boolean }) {
  return (
    <I18nextProvider i18n={i18n}>
      <div className="app-frame" data-scroll-mode="content" style={FRAME_STYLE}>
        <div className="app-content-column">
          <main id={MAIN_CONTENT_ID} className="app-content-main" style={{ height: 480 }}>
            <div className="app-page-outlet">
              <PageContainer
                header={{ title: "Form demo" }}
                footer={{ actions: <button type="button">Save changes</button>, sticky }}
              >
                <p style={{ height: bodyHeight }}>Form fields</p>
              </PageContainer>
            </div>
          </main>
        </div>
      </div>
    </I18nextProvider>
  );
}

// The footer toolbar is the row that holds the page's actions.
function toolbarBox() {
  const toolbar = page.getByRole("button", { name: "Save changes" }).element().parentElement;
  if (!toolbar) {
    throw new Error("Expected the footer toolbar");
  }
  return toolbar.getBoundingClientRect();
}

it("follows a short body with the footer toolbar and keeps it at the bottom while a long page scrolls", async () => {
  await page.viewport(1280, 800);
  const screen = await render(<FormPage bodyHeight={80} />);
  const main = page.getByRole("main");
  const save = page.getByRole("button", { name: "Save changes" });
  // Right after a short body, rather than at the bottom of the page area.
  const short = toolbarBox();
  const gap = short.top - page.getByText("Form fields").element().getBoundingClientRect().bottom;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(short.height);
  expect(short.bottom).toBeLessThan(main.element().getBoundingClientRect().bottom - short.height);
  await screen.rerender(<FormPage bodyHeight={2000} />);
  await userEvent.wheel(main, { delta: { y: 800 } });
  await expect.poll(() => main.element().scrollTop).toBeGreaterThan(400);
  await expect.element(save).toBeInViewport({ ratio: 1 });
  expect(Math.round(toolbarBox().bottom)).toBe(
    Math.round(main.element().getBoundingClientRect().bottom),
  );
  // Without sticky, the same scroll leaves the toolbar at the end of the long body.
  await screen.rerender(<FormPage bodyHeight={2000} sticky={false} />);
  expect(main.element().scrollTop).toBeGreaterThan(400);
  await expect.element(save).not.toBeInViewport();
});
