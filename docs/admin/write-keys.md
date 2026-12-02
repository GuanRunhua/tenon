# Write keys and manual retry

## Contracts

Every Admin RPC write sends its action's UUID through `TenonClientContext.idempotencyKey`; the RPC link sets `Idempotency-Key`. The 22 write hooks outside locale/preferences require `mutateAsync(input, idempotencyKey)`. `useUpdateLocale` and `useUpdatePreferences` keep `mutateAsync(input)` and generate a fresh key in `use-preference-mutation` when each queued request starts; these controls have no manual write retry. Profile queues `{ input, idempotencyKey }` through its existing account queue.

Keep a key only after `isUnconfirmedWrite`: a communication outcome that cannot confirm the write, or `EMAIL_OUTCOME_UNCONFIRMED`. Success and every other rejection retire it, including terminal `EMAIL_DELIVERY_FAILED`; the next deliberate send can then create a new link/email. An observed edit, including edit then revert, a changed target or closing the action retires it too. Writes never retry automatically or on reconnect. This rule follows [ADR 0004](../adr/0004-request-idempotency.md); it does not replace native authentication or appearance recovery.

| Holder | Retry and retirement |
| --- | --- |
| Managed form | Business `onSubmit` passes `submission.idempotencyKey` to its RPC hooks; [form submission](contracts/form-submission.md) owns key lifetime and validation-blocked attempts. |
| ConfirmDialog | Retains the key for an unconfirmed retry while open; closing retires it. |
| Device confirmation | Retains the key for the selected target while open; another target or closing retires it. Its read-state eligibility guard still applies. |
| `useTableActions().run` | Its non-expiring unconfirmed toast offers Retry with the same key and write callback. A new `run` starts a new action. The toast closes when its list unmounts, so no Retry outlives its table ([table action regressions](../../apps/admin/src/components/tenon/tenon-table/hooks/use-table-actions.browser.test.tsx)). |
| Undo notification (`TableAcknowledgement.undo`) | Creates one key when it opens and keeps it across Try again after an unconfirmed undo; success or rejection ends the notification's action. It closes with its list. |

One action may reuse a key across different procedures, as create → roles → welcome email does. A loop over different targets of the same procedure needs a key per target. Business callbacks rethrow unconfirmed failures to the managed boundary; they do not report key outcomes themselves. Preserve known ACKs and retry only unfinished stages.

## Confirmation-state review

When reviewing a write confirmation, trace pending, rejected, unconfirmed and acknowledged outcomes through Cancel, Escape, close, unmount and background read changes. Check the holder's key lifetime for RPC writes; native recovery that survives dismissal must remain reachable. Recheck the caller's defined eligibility/readiness guard both on the button and in the confirm handler; preserve callers whose approved retry contract permits writes after a read failure.

Mounted regressions should distinguish unconfirmed RPC write → unchanged retry with the same key, close/reopen → new key, and open confirmation → read failure → blocked confirm → read-only recovery. A test that only inspects the disabled button misses stale handlers and dismissal paths.

## Validation and error matrix

| Condition | Presentation and recovery |
| --- | --- |
| Unconfirmed native authentication write | Keep its existing reload/session-check recovery and workflow guard; these endpoints are outside RPC idempotency. |
| Unconfirmed RPC write, including Profile and device revocation | Show retry feedback; the unchanged action retries manually with its retained key. Immediate actions offer Retry; forms keep submit available after pending ends. |

Both unconfirmed rows, and locale or preference saves that lock until reload, show `common:errors.writeUnconfirmed` ("We could not confirm the result."). The message names no action, because the control beside it differs by flow: Save, Retry or Reload.

## Required tests

- Preserve action-key regressions: one real hook proves header transport; managed forms keep an unchanged unconfirmed key and retire it on edits/reverts, rejection and success; a validation-blocked attempt sends nothing and retains the pending action key. ConfirmDialog and device confirmation cover retry, target and close lifetimes; table toast Retry and the Undo notification's Try again use the original key. Welcome email retries after `EMAIL_DELIVERY_FAILED` use a new key. Preference requests generate keys at queued dispatch; Profile preserves the caller's key through its queue.
