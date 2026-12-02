// Bottom-right toasts that close on their own: 10 seconds when they offer an action or report an
// error, 5 otherwise (D-911). The Toaster passes the default, so the countdown bar reads it too.
export const TOAST_TIMEOUT = 5_000;
export const TOAST_LONG_TIMEOUT = 10_000;
