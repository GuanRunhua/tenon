# TenonCopyButton

- [TenonCopyButton](../../../apps/admin/src/components/tenon/tenon-copy-button/tenon-copy-button.tsx) is every copy action: icon-only without children, labelled with them. It writes with `navigator.clipboard.writeText`, keeps the copied state for 2 seconds with an unmount-safe timer and announces through a polite region mounted from the start. A refused write shows a selected read-only textarea with a manual-copy hint, after the button or in the caller's `fallbackContainer`; there is no global message. TenonValue and TenonDescriptions `copyable` use the icon-only form; the credential slip and backup codes use the labelled form as the primary action in their bodies.

## Visual design

### Value Text

- **Copy:** one copy button serves every copy action. The icon-only form is a 28px ghost icon button (a 44px touch target on coarse pointers) that keeps a copyable value on its 20px text line; it swaps to a check with a "Copied" tooltip. The labelled form keeps its Button variant, outline by default, and swaps its icon and text to "Copied". Both reset after 2 seconds and announce politely. If the clipboard refuses, a selected read-only monospace textarea named after the value opens where the caller places it, below the value row or above dialog actions, with a 14px Quiet Grey hint above it, and stays until a later copy works. There is no global message.
