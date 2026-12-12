import { use, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it, onTestFinished, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";

import { LazyBoundary } from "./lazy-boundary.tsx";

it("isolates a failed lazy chunk import without unmounting sibling inputs and recovers on Retry", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  let shouldFail = true;
  let attempts = 0;
  const loader = createLazyModuleLoader(async () => {
    attempts++;
    if (shouldFail) {
      throw new Error("Chunk load failed");
    }
    return {
      Panel: () => <div data-testid="loaded-panel">Loaded panel</div>,
    };
  });

  function LazyPanel() {
    const { Panel } = use(loader.load());
    return <Panel />;
  }

  function Harness() {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState("Unsaved form text");
    return (
      <I18nextProvider i18n={createI18n()}>
        <div>
          <input aria-label="Draft" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button type="button" onClick={() => setOpen(true)}>
            Open panel
          </button>
          {open && (
            <LazyBoundary
              fallback={<div data-testid="loading">Loading</div>}
              onRetry={loader.reset}
            >
              <LazyPanel />
            </LazyBoundary>
          )}
        </div>
      </I18nextProvider>
    );
  }

  try {
    await render(<Harness />);
    await userEvent.click(page.getByRole("button", { name: "Open panel" }));
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Reload page" })).toBeVisible();
    // Outer form state remains mounted and untouched.
    await expect
      .element(page.getByRole("textbox", { name: "Draft" }))
      .toHaveValue("Unsaved form text");
    expect(attempts).toBe(1);

    shouldFail = false;
    await userEvent.click(page.getByRole("button", { name: "Try again" }));
    await expect.element(page.getByTestId("loaded-panel")).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Draft" }))
      .toHaveValue("Unsaved form text");
    expect(attempts).toBe(2);
  } finally {
    consoleError.mockRestore();
  }
});

it("recovers a real dynamic import after a 503 response while keeping Reload page available", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const chunkPath = `/__tenon-lazy-retry-${Date.now()}.mjs`;
  const chunkUrl = new URL(chunkPath, window.location.origin).href;
  const session = cdp();
  let requests = 0;
  const handlePaused = (event: { requestId: string }) => {
    requests += 1;
    if (requests === 1) {
      void session.send("Fetch.fulfillRequest", {
        requestId: event.requestId,
        responseCode: 503,
        responseHeaders: [{ name: "content-type", value: "text/plain" }],
        body: btoa("Service Unavailable"),
      });
      return;
    }
    void session.send("Fetch.fulfillRequest", {
      requestId: event.requestId,
      responseCode: 200,
      responseHeaders: [{ name: "content-type", value: "application/javascript" }],
      body: btoa('export const label = "Recovered real import";'),
    });
  };
  await session.send("Fetch.enable", { patterns: [{ urlPattern: `*${chunkPath}` }] });
  session.on("Fetch.requestPaused", handlePaused);
  onTestFinished(async () => {
    session.off("Fetch.requestPaused", handlePaused);
    await session.send("Fetch.disable");
  });

  const loader = createLazyModuleLoader(async () => {
    const mod: unknown = await import(/* @vite-ignore */ chunkUrl);
    if (
      typeof mod === "object" &&
      mod !== null &&
      "label" in mod &&
      typeof mod.label === "string"
    ) {
      return { label: mod.label };
    }
    throw new Error("Unexpected lazy module shape");
  });

  function RealLazyPanel() {
    const mod = use(loader.load());
    return <div data-testid="real-import-panel">{mod.label}</div>;
  }

  function Harness() {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState("Draft kept across 503");
    return (
      <I18nextProvider i18n={createI18n()}>
        <div>
          <input aria-label="Draft" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button type="button" onClick={() => setOpen(true)}>
            Load real chunk
          </button>
          {open && (
            <LazyBoundary
              fallback={<div data-testid="loading">Loading</div>}
              onRetry={loader.reset}
            >
              <RealLazyPanel />
            </LazyBoundary>
          )}
        </div>
      </I18nextProvider>
    );
  }

  try {
    await render(<Harness />);
    await userEvent.click(page.getByRole("button", { name: "Load real chunk" }));
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Reload page" })).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Draft" }))
      .toHaveValue("Draft kept across 503");
    expect(requests).toBe(1);

    await userEvent.click(page.getByRole("button", { name: "Try again" }));
    await expect
      .element(page.getByTestId("real-import-panel"))
      .toHaveTextContent("Recovered real import");
    await expect
      .element(page.getByRole("textbox", { name: "Draft" }))
      .toHaveValue("Draft kept across 503");
    expect(requests).toBe(2);
  } finally {
    consoleError.mockRestore();
  }
});
