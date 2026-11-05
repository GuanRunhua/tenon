import { useRef, useState } from "react";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";

import { ActionsMenu } from "./actions-menu.tsx";

// A page header's More menu whose item opens a confirmation. Like a dialog opener that records
// the focused element, the confirmation returns focus to whatever had focus when it opened.
function Header() {
  const opener = useRef<HTMLElement | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  return (
    <>
      <ActionsMenu
        label="More actions"
        trigger={<Button type="button" variant="outline" size="icon" />}
        items={[
          {
            key: "archive",
            label: "Archive",
            onSelect: () => {
              opener.current =
                document.activeElement instanceof HTMLElement ? document.activeElement : null;
              setIsConfirming(true);
            },
          },
        ]}
      />
      <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
        <AlertDialogContent finalFocus={opener}>
          <AlertDialogTitle>Archive this record?</AlertDialogTitle>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

it("focuses its trigger before an item opens a dialog, so the dialog returns focus there", async () => {
  await render(<Header />);
  const more = page.getByRole("button", { name: "More actions" });
  await userEvent.click(more);
  await userEvent.click(page.getByRole("menuitem", { name: "Archive" }));
  await expect
    .element(page.getByRole("alertdialog", { name: "Archive this record?" }))
    .toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Cancel" }));
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await expect.element(more).toHaveFocus();
});
