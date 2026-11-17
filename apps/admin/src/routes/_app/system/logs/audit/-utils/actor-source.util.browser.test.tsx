import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider, QueryObserver, useQuery } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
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
    version: 0,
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
let client: QueryClient;
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  client.clear();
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
// A React reader of the canonical page: once it shows the page, React has committed that update.
function CanonicalProbe() {
  const { isSuccess } = useQuery(getUserListQueryOptions(INPUT));
  return isSuccess ? <output>Canonical page committed</output> : null;
}
function Members({ source, probe = false }: { source: ReferenceSource; probe?: boolean }) {
  return (
    <I18nextProvider i18n={createI18n()}>
      <QueryClientProvider client={client}>
        <Member source={source} label="Actor" />
        <Member source={source} label="Secondary" />
        {probe && <CanonicalProbe />}
      </QueryClientProvider>
    </I18nextProvider>
  );
}
const actor = page.getByRole("combobox", { name: "Actor", exact: true });

it("shares the canonical raw page and pending read with the mounted member, without fake continuation", async () => {
  const response = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  const canonical = getUserListQueryOptions(INPUT);
  const observer = new QueryObserver(client, canonical);
  const unsubscribe = observer.subscribe(() => {});
  const source = createActorSource(ANONYMOUS, []);
  await render(<Members source={source} />);
  await userEvent.click(actor);
  await userEvent.keyboard("{ArrowDown}");
  expect(observer.getCurrentResult().isPending).toBe(true);
  expect(fetch).toHaveBeenCalledOnce();
  response.resolve(Response.json({ json: PAGE }));
  await expect
    .poll(() => (page.getByRole("option").elements()[0] ?? null)?.textContent)
    .toContain("Anonymous");
  await expect.poll(() => document.body.textContent).toContain("Actor 0actor0@example.testDeleted");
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
  expect(page.getByRole("option").elements()).toHaveLength(21);
  expect(source.getOption(FIRST_ACTOR_ID)).toMatchObject({
    label: "Actor 0",
    description: "actor0@example.test",
    deleted: true,
  });
  unsubscribe();
});
it("never lends cached privileged options to the distinct anonymous source after a permission switch", async () => {
  // The seeded page ages on the test clock, so a slow render or open cannot pass its staleTime and
  // refetch it before the switch.
  vi.useFakeTimers({ toFake: ["Date"] });
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: PAGE }));
  client.setQueryData(getUserListQueryOptions(INPUT).queryKey, PAGE);
  const screen = await render(<Members source={createActorSource(ANONYMOUS, [])} />);
  await userEvent.click(actor);
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(() => document.body.textContent).toContain("Actor 0");
  const anonymous = createAnonymousActorSource(ANONYMOUS);
  await screen.rerender(<Members source={anonymous} />);
  await expect
    .poll(() => [...page.getByRole("option").elements()].map((option) => option.textContent))
    .toStrictEqual(["Anonymous"]);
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
  await render(<Members source={source} />);
  await userEvent.click(actor);
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(() => document.body.textContent).toContain("Actor 0");
  await userEvent.fill(actor, "empty");
  await expect
    .poll(() => [...page.getByRole("option").elements()].map((option) => option.textContent))
    .toStrictEqual(["Anonymous"]);
  expect(source.getOption(FIRST_ACTOR_ID)?.label).toBe("Actor 0");
});

it("keeps a late privileged raw response out of the current anonymous member", async () => {
  const response = Promise.withResolvers<Response>();
  vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  const observer = new QueryObserver(client, getUserListQueryOptions(INPUT));
  const unsubscribe = observer.subscribe(() => {});
  const screen = await render(<Members source={createActorSource(ANONYMOUS, [])} probe />);
  await userEvent.click(actor);
  await userEvent.keyboard("{ArrowDown}");
  const anonymous = createAnonymousActorSource(ANONYMOUS);
  await screen.rerender(<Members source={anonymous} probe />);
  await expect
    .poll(() => [...page.getByRole("option").elements()].map((option) => option.textContent))
    .toStrictEqual(["Anonymous"]);
  response.resolve(Response.json({ json: PAGE }));
  await expect.poll(() => observer.getCurrentResult().isSuccess).toBe(true);
  // Query notifies React after the observer result changes; wait for that commit before the negative.
  await expect.element(page.getByText("Canonical page committed")).toBeInTheDocument();
  expect(client.getQueryData(getUserListQueryOptions(INPUT).queryKey)).toStrictEqual(PAGE);
  expect(
    [...page.getByRole("option").elements()].map((option) => option.textContent),
  ).toStrictEqual(["Anonymous"]);
  expect(anonymous.getOption(FIRST_ACTOR_ID)).toBeUndefined();
  unsubscribe();
});
it("retries a failed canonical member read without presenting it as empty or inventing another page", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(Response.json({ json: PAGE }));
  await render(<Members source={createActorSource(ANONYMOUS, [])} />);
  await userEvent.click(actor);
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(page.getByRole("option", { name: "Retry", exact: true })).toBeVisible();
  expect(document.body.textContent).not.toContain("No options");
  await userEvent.click(page.getByRole("option", { name: "Retry", exact: true }));
  await expect.poll(() => document.body.textContent).toContain("Actor 0");
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(document.body.textContent).toContain("More results available. Refine your search.");
});
