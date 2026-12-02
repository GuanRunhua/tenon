import NiceModal from "@ebay/nice-modal-react";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useUndoDeleteRole } from "#/lib/apis/role/undo-delete-role.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { Role } from "@tenon/contracts";

import { DeleteRoleDialog } from "./delete-role-dialog.tsx";

const ROLE: Role = {
  id: "019a17e4-3c4b-7000-8000-000000000010",
  key: "readers",
  name: { en: "Readers" },
  status: "active",
  permissions: [],
  memberCount: 2,
  createdAt: "2026-10-01T00:00:00Z",
  version: 5,
};
let screen: Awaited<ReturnType<typeof render>> | undefined;
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  vi.restoreAllMocks();
});

it("acknowledges a delete with an Undo that sends back the version the delete wrote", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  // The page owns the undo write and passes it to the dialog, as this opener does.
  function Opener() {
    const undoDelete = useUndoDeleteRole();
    return (
      <button
        type="button"
        onClick={() =>
          void NiceModal.show(DeleteRoleDialog, {
            role: ROLE,
            undoDelete: undoDelete.mutateAsync,
            onAcknowledged: acknowledged,
          })
        }
      >
        Open
      </button>
    );
  }
  screen = await render(
    <QueryClientProvider client={cache}>
      <I18nextProvider i18n={i18n}>
        <NiceModal.Provider>
          <Opener />
        </NiceModal.Provider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ json: { roleId: ROLE.id, version: 6 } }))
    .mockResolvedValueOnce(Response.json({ json: { roleId: ROLE.id } }));
  await userEvent.click(page.getByRole("button", { name: "Open", exact: true }));
  // Only the Undo brings members back; the confirmation promises nothing for a later restore.
  await expect
    .element(page.getByRole("alertdialog"))
    .toMatchTextContent("restoring the role from Deleted later brings back no members");
  await userEvent.click(page.getByRole("button", { name: "Delete", exact: true }));
  await expect.poll(() => acknowledged).toHaveBeenCalledOnce();
  const undo = acknowledged.mock.calls[0]?.[0].undo;
  expect(acknowledged.mock.calls[0]?.[0].rowId).toBe(ROLE.id);
  const key = crypto.randomUUID();
  await undo?.write(key);
  const [url, init] = request.mock.calls[1] ?? [];
  expect(url).toBe("/api/rpc/role/undoDelete");
  expect(new Headers(init?.headers).get("idempotency-key")).toBe(key);
  if (typeof init?.body !== "string") {
    throw new Error("Expected RPC JSON input");
  }
  expect(JSON.parse(init.body)).toStrictEqual({
    json: { roleId: ROLE.id, version: 6 },
  });
});
