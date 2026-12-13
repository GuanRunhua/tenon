import { cdp } from "vite-plus/test/browser";

// Setup for the `browser` and `browser-clipboard` projects. Touch emulation belongs to the page,
// which the files of one worker use in turn. Headless Chromium on Linux reports no pointer once
// touch emulation is set at all, even to off on a page that never turned it on, so hover styles
// stop applying in every later file. A file that sets touch emulation is named
// `*.touch.browser.test.tsx` and runs in the `browser-touch` project; here any such call fails.
const session = cdp();
const send = session.send.bind(session);
session.send = (method, params) =>
  method === "Emulation.setTouchEmulationEnabled"
    ? Promise.reject(
        new Error(
          "Touch emulation leaves no mouse on Linux for later files: name this test file *.touch.browser.test.tsx",
        ),
      )
    : send(method, params);
