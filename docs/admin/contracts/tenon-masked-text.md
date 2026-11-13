# TenonMaskedText

- [TenonMaskedText](../../../apps/admin/src/components/tenon/tenon-masked-text/tenon-masked-text.tsx) masks for display only. With `value` the toggle reveals locally; with `reveal` the first reveal awaits the caller's function with immediate inline Loading, shows a retryable error with its reference, and keeps the loaded value while mounted. The credential slip's initial password uses it. Server-side masking, permission-gated values and reveal auditing are not implemented.

## Visual design

### Value Text

- **Masked text:** the masked form, 16 bullets by default, a server's form such as `138****5678`, or the value's visible first and last characters, followed by a 28px ghost eye toggle whose name alone, such as "Show password" or "Hide password", states its action, with no pressed state. A value loaded on reveal shows the spinner and "Loading full value…" beside the toggle; a failure follows on its own line in 14px destructive text with a link-style "Try again" and any error reference. Focus stays on the toggle.
