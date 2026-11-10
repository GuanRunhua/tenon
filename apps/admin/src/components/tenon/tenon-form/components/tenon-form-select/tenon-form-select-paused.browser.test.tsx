import { useForm } from "@tanstack/react-form";
import {
  keepPreviousData,
  onlineManager,
  QueryClient,
  QueryClientProvider,
  queryOptions,
} from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormSelectSourceParameters } from "../../types/tenon-form-fields.types.ts";

const WAITING = "You're offline. Loading will continue when you're back online.";
type Result = { options: { value: string; label: string }[]; nextPageParam: number | null };
const FIRST: Result = { options: [{ value: "one", label: "First role" }], nextPageParam: null };
let client: QueryClient | undefined;
afterEach(() => {
  client?.clear();
  onlineManager.setOnline(true);
});

// Exercise the real member and page chain; the source keeps the same placeholder policy as APIs.
async function mount(read: (search: string, page: number) => Promise<Result>, enabled = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client = queryClient;
  const i18n = createI18n();
  function Owner() {
    const form = useForm({ defaultValues: { role: "" } });
    const fields = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <fields.TenonFormSelect
          name="role"
          label="Role"
          source={{
            getQueryOptions: ({ search, pageParam }: TenonFormSelectSourceParameters<number>) =>
              queryOptions({
                queryKey: ["paused-select", search, pageParam ?? 1],
                queryFn: () => read(search, pageParam ?? 1),
                placeholderData: keepPreviousData,
                enabled,
              }),
            transform: (result: Result) => result,
          }}
        />
      </TenonForm>
    );
  }
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <Owner />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await userEvent.click(page.getByRole("combobox", { name: "Role", exact: true }));
  return { queryClient, i18n };
}

it("shows paused first/current-cache reads above options, keeps keyboard selection, and discards previous-search options", async () => {
  onlineManager.setOnline(false);
  const pending = Promise.withResolvers<Result>();
  const read = vi
    .fn<(search: string, page: number) => Promise<Result>>()
    .mockReturnValue(pending.promise);
  const fixture = await mount(read);
  const input = page.getByRole("combobox", { name: "Role", exact: true });
  await expect.element(page.getByText(WAITING, { exact: true })).toBeVisible();
  expect(read).not.toHaveBeenCalled();
  expect(document.querySelector('[data-slot="combobox-empty"]')?.textContent).toBe("");
  expect(document.querySelector('[role="status"] svg')).toBeNull();
  onlineManager.setOnline(true);
  await expect.poll(() => read.mock.calls.length).toBe(1);
  await expect.element(page.getByText(WAITING)).not.toBeInTheDocument();
  pending.resolve(FIRST);
  await expect.element(page.getByRole("option", { name: "First role", exact: true })).toBeVisible();
  onlineManager.setOnline(false);
  void fixture.queryClient.refetchQueries();
  await expect.element(page.getByText(WAITING, { exact: true })).toBeVisible();
  const status = document.querySelector('[data-slot="combobox-content"] [role="status"]');
  const option = page.getByRole("option", { name: "First role", exact: true }).element();
  expect(
    (status?.compareDocumentPosition(option) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await expect.element(input).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect.element(input).toHaveValue("First role");
  await userEvent.click(input);
  await userEvent.fill(input, "Other");
  await expect
    .poll(() => fixture.queryClient.getQueryState(["paused-select", "Other", 1])?.fetchStatus)
    .toBe("paused");
  await expect.element(page.getByText(WAITING, { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("option", { name: "First role", exact: true }))
    .not.toBeInTheDocument();
  await expect.element(input).toHaveFocus();
  await fixture.i18n.changeLanguage("zh-CN");
  await expect
    .element(page.getByText("网络已断开，恢复连接后将继续加载。", { exact: true }))
    .toBeVisible();
});

it("places an actually requested paused later page below cached options", async () => {
  const read = vi
    .fn<(search: string, page: number) => Promise<Result>>()
    .mockImplementation(async () => {
      onlineManager.setOnline(false);
      return { ...FIRST, nextPageParam: 2 };
    });
  await mount(read);
  await expect.element(page.getByText(WAITING, { exact: true })).toBeVisible();
  expect(read).toHaveBeenCalledTimes(1);
  const option = page.getByRole("option", { name: "First role", exact: true }).element();
  const statuses = document.querySelectorAll('[data-slot="combobox-content"] [role="status"]');
  expect(
    option.compareDocumentPosition(statuses[statuses.length - 1] ?? option) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it("keeps disabled idle sources distinct from paused reads", async () => {
  onlineManager.setOnline(false);
  const read = vi.fn<(search: string, page: number) => Promise<Result>>();
  const fixture = await mount(read, false);
  // A shared Query may pause for another consumer while this source's observer stays disabled.
  const sharedRead = fixture.queryClient.fetchQuery({
    queryKey: ["paused-select", "", 1],
    queryFn: async () => FIRST,
  });
  await expect
    .poll(() => fixture.queryClient.getQueryState(["paused-select", "", 1])?.fetchStatus)
    .toBe("paused");
  await expect
    .element(page.getByText("Options have not loaded yet.", { exact: true }))
    .toBeVisible();
  await expect.element(page.getByText(WAITING)).not.toBeInTheDocument();
  expect(read).not.toHaveBeenCalled();
  onlineManager.setOnline(true);
  await sharedRead;
});

it("replaces a failed page's Retry with paused feedback and resumes its original read", async () => {
  const read = vi
    .fn<(search: string, page: number) => Promise<Result>>()
    .mockRejectedValueOnce(new Error("read failed"))
    .mockResolvedValue(FIRST);
  await mount(read);
  await expect.element(page.getByRole("option", { name: "Retry", exact: true })).toBeVisible();
  onlineManager.setOnline(false);
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect.element(page.getByText(WAITING, { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("option", { name: "Retry", exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByText("Couldn't load options", { exact: true }))
    .not.toBeInTheDocument();
  expect(read).toHaveBeenCalledTimes(1);
  onlineManager.setOnline(true);
  await expect.element(page.getByRole("option", { name: "First role", exact: true })).toBeVisible();
  expect(read).toHaveBeenCalledTimes(2);
});
