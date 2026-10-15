// @vitest-environment jsdom
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { Loading } from "./loading.tsx";

// Render under the application's translation owner and return Loading's own element. jsdom runs no
// CSS animation, so the reveal's class and delay variable stand for the delayed reveal.
function renderLoading(element: ReactElement, i18n = createI18n()) {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>{element}</I18nextProvider>,
  );
  const loading = container.firstElementChild;
  if (!(loading instanceof HTMLElement)) {
    throw new Error("Loading element missing");
  }
  return loading;
}

it("shows a spinner and the common label as a polite status after 300ms by default", async () => {
  const i18n = createI18n();
  const loading = renderLoading(<Loading />, i18n);
  expect(loading.tagName).toBe("SPAN");
  expect(loading.getAttribute("role")).toBe("status");
  expect(loading.textContent).toBe("Loading…");
  expect(loading.classList).toContain("animate-loading-reveal");
  expect(loading.classList).toContain("inline-flex");
  expect(loading.style.getPropertyValue("--loading-delay")).toBe("300ms");
  // The spinner is decorative and stops turning under reduced motion; the reveal is a wait rather
  // than motion, so reduced motion leaves it alone.
  const spinner = loading.querySelector("svg");
  expect(spinner?.getAttribute("aria-hidden")).toBe("true");
  expect(spinner?.classList).toContain("animate-spin");
  expect(spinner?.classList).toContain("motion-reduce:animate-none");
  expect(loading.className).not.toContain("motion-reduce");
  await i18n.changeLanguage("zh-CN");
  expect(renderLoading(<Loading />, i18n).textContent).toBe("加载中…");
});

it("passes its delay to the reveal, where 0 shows it at once", () => {
  const delays = [0, 1200].map((delay) =>
    renderLoading(<Loading delay={delay} />).style.getPropertyValue("--loading-delay"),
  );
  expect(delays).toStrictEqual(["0ms", "1200ms"]);
});

it("shows a custom label beside the spinner, and reads the label for a custom indicator", () => {
  const labelled = renderLoading(<Loading label="Loading roles…" />);
  expect(labelled.textContent).toBe("Loading roles…");
  expect(labelled.querySelector("svg")).not.toBeNull();
  const skeleton = renderLoading(
    <Loading
      label="Loading rows…"
      indicator={<span data-skeleton="" className="block h-4" />}
      className="flex flex-col"
    />,
  );
  // The indicator replaces the spinner and label; screen readers skip it and read the label.
  expect(skeleton.querySelector("svg")).toBeNull();
  expect(skeleton.querySelector("[data-skeleton]")?.closest('[aria-hidden="true"]')).not.toBeNull();
  expect(skeleton.querySelector(".sr-only")?.textContent).toBe("Loading rows…");
  expect(skeleton.getAttribute("role")).toBe("status");
  // className sets the layout in place of the inline default.
  expect(skeleton.classList).toContain("flex");
  expect(skeleton.classList).not.toContain("inline-flex");
  expect(skeleton.classList).toContain("animate-loading-reveal");
});

it("drops the status role when silent, leaving announcements to the caller's live region", () => {
  const silent = renderLoading(<Loading silent label="Loading options…" />);
  expect(silent.hasAttribute("role")).toBe(false);
  expect(silent.textContent).toBe("Loading options…");
  expect(silent.classList).toContain("animate-loading-reveal");
  expect(silent.style.getPropertyValue("--loading-delay")).toBe("300ms");
});
