// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { z } from "zod";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { ReferenceSource } from "#/components/tenon/tenon-table/tenon-table.tsx";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { userSearchConfig } from "@tenon/contracts";
import { USER_STATUSES } from "@tenon/contracts/schemas";

import { createActorSource, createAnonymousActorSource } from "./actor-source.util.ts";

const ANONYMOUS = { id: "@null", label: "Anonymous" };
const PAGE: z.output<typeof userSearchConfig.offsetOutput> = {
  items: Array.from({ length: 20 }, (_, index) => ({
    id: `019a17e4-3c4b-7000-8000-${String(index).padStart(12, "0")}`,
    name: `Actor ${index}`,
    email: `actor${index}@example.test`,
    status: index === 0 ? "deleted" : "active",
    isSuperAdmin: false,
    twoFactorEnabled: false,
    roles: [],
    lastSignInAt: null,
    createdAt: "2026-10-04T00:00:00Z",
  })),
  pagination: {
    page: 1,
    pageSize: 20,
    total: 21,
    pageCount: 2,
    hasNextPage: true,
    hasPreviousPage: false,
  },
};
const FIRST_ACTOR_ID = PAGE.items.at(0)?.id;
if (!FIRST_ACTOR_ID) {
  throw new Error("Expected the first actor fixture");
}
const INPUT = {
  page: 1,
  pageSize: 20,
  filter: {
    combinator: "and",
    rules: [{ field: "status", operator: "in", value: [...USER_STATUSES] }],
  },
} satisfies z.input<typeof userSearchConfig.offsetInput>;
let root: Root | undefined;
let client: QueryClient;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  client.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function Member({ source, label }: { source: ReferenceSource; label: string }) {
  const form = useForm({ defaultValues: { actor: new Array<string>() } });
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      {source.withDefinition((definition) => (
        <TenonFormSelect
          name="actor"
          label={label}
          multiple
          source={definition}
          renderOption={(option) => (
            <span>
              {option.label}
              {option.description}
              {option.deleted && "Deleted"}
            </span>
          )}
        />
      ))}
    </TenonForm>
  );
}
async function mount(source: ReferenceSource) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const render = async (next: ReferenceSource) =>
    act(async () =>
      root?.render(
        <I18nextProvider i18n={createI18n()}>
          <QueryClientProvider client={client}>
            <Member source={next} label="Actor" />
            <Member source={next} label="Secondary" />
          </QueryClientProvider>
        </I18nextProvider>,
      ),
    );
  await render(source);
  const input = container.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (!input) {
    throw new Error("Expected real actor member");
  }
  await act(async () => {
    input.focus();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  return { input, render };
}
it("shares the canonical raw page and pending read with the mounted member, without fake continuation", async () => {
  const response = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  const canonical = getUserListQueryOptions(INPUT);
  const observer = new QueryObserver(client, canonical);
  const unsubscribe = observer.subscribe(() => {});
  const source = createActorSource(ANONYMOUS, []);
  await mount(source);
  expect(observer.getCurrentResult().isPending).toBe(true);
  expect(fetch).toHaveBeenCalledOnce();
  await act(async () => response.resolve(Response.json({ json: PAGE })));
  await vi.waitFor(() =>
    expect(document.querySelector('[role="option"]')?.textContent).toContain("Anonymous"),
  );
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Actor 0actor0@example.testDeleted"),
  );
  expect(fetch).toHaveBeenCalledOnce();
  const body = fetch.mock.calls[0]?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected canonical wire input");
  }
  expect(JSON.parse(body)).toStrictEqual({ json: userSearchConfig.input.parse(INPUT) });
  expect(client.getQueryData(canonical.queryKey)).toStrictEqual(PAGE);
  expect(observer.getCurrentResult().data).toStrictEqual(PAGE);
  expect(document.body.textContent).toContain("More results available. Refine your search.");
  expect(document.body.textContent).not.toContain("That's all");
  expect(document.querySelectorAll('[role="option"]')).toHaveLength(21);
  expect(source.getOption(FIRST_ACTOR_ID)).toMatchObject({
    label: "Actor 0",
    description: "actor0@example.test",
    deleted: true,
  });
  unsubscribe();
});
it("never lends cached privileged options to the distinct anonymous source after a permission switch", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: PAGE }));
  client.setQueryData(getUserListQueryOptions(INPUT).queryKey, PAGE);
  const fixture = await mount(createActorSource(ANONYMOUS, []));
  await vi.waitFor(() => expect(document.body.textContent).toContain("Actor 0"));
  const anonymous = createAnonymousActorSource(ANONYMOUS);
  await fixture.render(anonymous);
  await vi.waitFor(() =>
    expect(
      [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent),
    ).toStrictEqual(["Anonymous"]),
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(anonymous.getOption(FIRST_ACTOR_ID)).toBeUndefined();
  expect(client.getQueryData(getUserListQueryOptions(INPUT).queryKey)).toStrictEqual(PAGE);
});
it("keeps selected metadata when two mounted observers project different searches and one remains closed", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ json: PAGE }))
    .mockResolvedValueOnce(
      Response.json({
        json: {
          ...PAGE,
          items: [],
          pagination: { ...PAGE.pagination, total: 0, pageCount: 0, hasNextPage: false },
        },
      }),
    );
  const source = createActorSource(ANONYMOUS, []);
  const fixture = await mount(source);
  await vi.waitFor(() => expect(document.body.textContent).toContain("Actor 0"));
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      fixture.input,
      "empty",
    );
    fixture.input.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText" }),
    );
  });
  await vi.waitFor(() =>
    expect(
      [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent),
    ).toStrictEqual(["Anonymous"]),
  );
  expect(source.getOption(FIRST_ACTOR_ID)?.label).toBe("Actor 0");
});

it("keeps a late privileged raw response out of the current anonymous member", async () => {
  const response = Promise.withResolvers<Response>();
  vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  const observer = new QueryObserver(client, getUserListQueryOptions(INPUT));
  const unsubscribe = observer.subscribe(() => {});
  const fixture = await mount(createActorSource(ANONYMOUS, []));
  const anonymous = createAnonymousActorSource(ANONYMOUS);
  await fixture.render(anonymous);
  await vi.waitFor(() =>
    expect(
      [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent),
    ).toStrictEqual(["Anonymous"]),
  );
  await act(async () => response.resolve(Response.json({ json: PAGE })));
  await vi.waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));
  expect(client.getQueryData(getUserListQueryOptions(INPUT).queryKey)).toStrictEqual(PAGE);
  expect(
    [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent),
  ).toStrictEqual(["Anonymous"]);
  expect(anonymous.getOption(FIRST_ACTOR_ID)).toBeUndefined();
  unsubscribe();
});
it("retries a failed canonical member read without presenting it as empty or inventing another page", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(Response.json({ json: PAGE }));
  await mount(createActorSource(ANONYMOUS, []));
  let retry: HTMLElement | undefined;
  await vi.waitFor(() => {
    retry = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (option) => option.textContent === "Retry",
    );
    expect(retry).toBeDefined();
  });
  expect(document.body.textContent).not.toContain("No options");
  await act(async () => retry?.click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Actor 0"));
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(document.body.textContent).toContain("More results available. Refine your search.");
});
