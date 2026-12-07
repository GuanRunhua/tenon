import { userEvent } from "vite-plus/test/browser";

// Setup for the parallel `browser` project. Every page in the browser shares one clipboard, so a
// file that copies, cuts or pastes is named `*.clipboard.browser.test.tsx` and runs in the
// `browser-clipboard` project, one file at a time. Here those calls fail at once instead of
// changing what another file pastes.
// shortcut: a Ctrl+C/X/V pressed through `userEvent.keyboard` still passes; guard `keyboard` too if a test presses one.
for (const action of ["copy", "cut", "paste"] as const) {
  userEvent[action] = () =>
    Promise.reject(
      new Error(
        `userEvent.${action}() uses the shared clipboard: name this test file *.clipboard.browser.test.tsx`,
      ),
    );
}
