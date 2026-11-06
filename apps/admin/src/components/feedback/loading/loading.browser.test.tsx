import type { ReactElement } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { Loading } from "./loading.tsx";

function mount(element: ReactElement, i18n = createI18n()) {
  return render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}

function visibility(label: string) {
  return getComputedStyle(page.getByText(label).element().closest("[style]") ?? document.body)
    .visibility;
}

// Loading's own element: the inline wrapper that carries the reveal delay.
function loadingElement(label: string) {
  const element = page.getByText(label).element().closest("[style]");
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Loading element for ${label} missing`);
  }
  return element;
}

it("shows a spinner and the common label as a polite status after 300ms by default", async () => {
  const i18n = createI18n();
  const { unmount } = await mount(<Loading />, i18n);
  const status = page.getByRole("status");
  await expect.element(status).toHaveTextContent("Loading…");
  expect(status.element().tagName).toBe("SPAN");
  expect(getComputedStyle(status.element()).animationDelay).toBe("0.3s");
  // The spinner is decorative and stops turning under the browser project's reduced motion.
  const spinner = status.element().querySelector("svg");
  expect(spinner?.getAttribute("aria-hidden")).toBe("true");
  expect(spinner === null ? "" : getComputedStyle(spinner).animationName).toBe("none");
  await unmount();
  await i18n.changeLanguage("zh-CN");
  await mount(<Loading delay={0} />, i18n);
  await expect.element(page.getByRole("status")).toHaveTextContent("加载中…");
});

it("passes its delay to the reveal", async () => {
  await mount(
    <>
      <Loading label="Long" delay={1200} />
      <Loading label="Instant" delay={0} />
    </>,
  );
  expect(getComputedStyle(loadingElement("Long")).animationDelay).toBe("1.2s");
  expect(getComputedStyle(loadingElement("Instant")).animationDelay).toBe("0s");
});

it("shows a custom label beside the spinner, and reads the label for a custom indicator", async () => {
  await mount(
    <>
      <Loading label="Loading roles…" delay={0} />
      <Loading
        label="Loading rows…"
        delay={0}
        indicator={<span data-skeleton="" className="block h-4" />}
      />
    </>,
  );
  const statuses = page.getByRole("status");
  await expect.element(statuses.nth(0)).toHaveTextContent("Loading roles…");
  expect(statuses.nth(0).element().querySelector("svg")).not.toBeNull();
  const skeleton = statuses.nth(1).element();
  await expect.element(statuses.nth(1)).toHaveTextContent("Loading rows…");
  // The indicator replaces the spinner and label; screen readers skip it and read the label.
  expect(skeleton.querySelector("svg")).toBeNull();
  expect(skeleton.querySelector("[data-skeleton]")?.closest('[aria-hidden="true"]')).not.toBeNull();
  const label = page.getByText("Loading rows…").element();
  expect(label.closest('[aria-hidden="true"]')).toBeNull();
  // Visually hidden: the label takes no visible space beside the indicator.
  expect(label.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  expect(label.getBoundingClientRect().height).toBeLessThanOrEqual(1);
});

it("drops the status role when silent, leaving announcements to the caller's live region", async () => {
  await mount(<Loading silent label="Loading options…" />);
  await expect.element(page.getByText("Loading options…")).toBeInTheDocument();
  expect(page.getByRole("status").elements()).toHaveLength(0);
  const silent = loadingElement("Loading options…");
  expect(silent.hasAttribute("role")).toBe(false);
  expect(silent.textContent).toBe("Loading options…");
  expect(getComputedStyle(silent).animationDelay).toBe("0.3s");
});

// The browser project runs under reduced motion, which the reveal must not shorten: it is a wait.
// A one-second delay keeps the first read inside the wait even on a loaded machine.
it("stays hidden for its delay, then shows, while a zero delay shows at once", async () => {
  await mount(
    <>
      <Loading label="Delayed" delay={1000} />
      <Loading
        label="Skeleton rows"
        delay={1000}
        indicator={<span className="block h-4" />}
        className="flex flex-col"
      />
      <Loading label="At once" delay={0} />
    </>,
  );
  expect(visibility("Delayed")).toBe("hidden");
  expect(visibility("Skeleton rows")).toBe("hidden");
  expect(visibility("At once")).toBe("visible");
  await expect.poll(() => visibility("Delayed"), { timeout: 3000 }).toBe("visible");
  expect(visibility("Skeleton rows")).toBe("visible");
});
