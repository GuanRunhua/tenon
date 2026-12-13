import { useEffect, useState } from "react";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { DEFAULTS, harness, respond } from "#test/overlay-form.tsx";

// Shared by the pending TenonOverlayForm clipboard and touch tests, beside `overlay-form.tsx`.

// A business wrapper that confirms inside onSubmit, after validation, with a prompt rendered among
// its fields.
export function ConfirmingEditor() {
  const [question, setQuestion] = useState<{ answer: (isConfirmed: boolean) => void }>();
  const form = useTenonDialogForm({
    defaultValues: DEFAULTS,
    onSubmit: async ({ value, formApi }) => {
      const isConfirmed = await new Promise<boolean>((answer) => setQuestion({ answer }));
      setQuestion(undefined);
      return isConfirmed ? respond({ value, reset: () => formApi.reset() }) : false;
    },
  });
  useEffect(() => {
    harness.native = {
      read: () => form.store.get().values,
      setName: (name) => form.setFieldValue("name", name),
    };
  }, [form]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title="Edit item">
      <TenonFormInput name="name" label="Name" />
      <AlertDialog
        open={question !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            question?.answer(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save this item?</AlertDialogTitle>
            <AlertDialogDescription>The list shows the change at once.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <AlertDialogAction onClick={() => question?.answer(true)}>
              Confirm save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TenonDialogForm>
  );
}
