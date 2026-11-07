import { spawn } from "node:child_process";
import { Server } from "node:http";
import { fileURLToPath } from "node:url";

import { expect, it } from "vite-plus/test";

import { createAuthRequest, createTestRuntime } from "#test/runtime.ts";

it("drains an in-flight email before closing the Node pool", async () => {
  const runtime = createTestRuntime();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const provider = new Server((_request, response) => {
    started.resolve();
    void release.promise.then(() => {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ id: "node-background-provider" }));
    });
  });
  await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
  const address = provider.address();
  if (!address || typeof address === "string") {
    throw new Error("Expected provider port");
  }
  // Observe the real HTTP drain and pg pool boundary in the child without changing the entrypoint.
  const preload = `
  import { Pool } from ${JSON.stringify(import.meta.resolve("pg"))};
  import { Server } from "node:http";
  const end = Pool.prototype.end;
  Pool.prototype.end = function (...args) { process.send("pool-ending"); return end.apply(this, args); };
  const close = Server.prototype.close;
  Server.prototype.close = function (callback) {
    return close.call(this, (...args) => { process.send("http-drained"); callback(...args); });
  };
`;
  const listening = Promise.withResolvers<number>();
  const drained = Promise.withResolvers<void>();
  const ending = Promise.withResolvers<void>();
  const child = spawn(
    process.execPath,
    [
      `--import=data:text/javascript,${encodeURIComponent(preload)}`,
      fileURLToPath(new URL("./node.ts", import.meta.url)),
    ],
    {
      env: {
        ...runtime.config,
        PORT: "0",
        LOG_LEVEL: "info",
        EMAIL_PROVIDER: "resend",
        RESEND_API_KEY: "re_test",
        EMAIL_FROM: "test@example.test",
        RESEND_BASE_URL: `http://127.0.0.1:${address.port}`,
      },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      timeout: 10000,
    },
  );
  if (!child.stdout || !child.stderr) {
    child.kill("SIGKILL");
    throw new Error("Expected piped process output");
  }
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    stdout += chunk;
    const port = /"port":(\d+)/.exec(stdout)?.[1];
    if (port) {
      listening.resolve(Number(port));
    }
  });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr += chunk;
  });
  child.on("message", (message) => {
    if (message === "http-drained") {
      drained.resolve();
    }
    if (message === "pool-ending") {
      ending.resolve();
    }
  });
  const exited = new Promise<number | null>((resolve) => child.once("close", resolve));
  child.once("error", listening.reject);
  try {
    const port = await listening.promise;
    const email = `node-background-${crypto.randomUUID()}@example.test`;
    const { user } = await runtime.auth.api.createUser({
      body: { email, password: crypto.randomUUID(), name: "Node background" },
    });
    const incoming = createAuthRequest(
      "/api/auth/request-password-reset",
      { email },
      { "x-request-id": "node-background-reset", "x-real-ip": "198.18.78.1" },
    );
    const url = new URL(incoming.url);
    url.port = String(port);
    let response: Response | undefined;
    const responding = fetch(new Request(url, incoming)).then(async (result) => {
      await result.arrayBuffer();
      response = result;
    });
    await started.promise;
    try {
      await expect.poll(() => response?.status, { timeout: 2000 }).toBe(200);
    } finally {
      if (!response) {
        release.resolve();
      }
      await responding;
    }
    child.kill("SIGTERM");
    await drained.promise;
    release.resolve();
    await ending.promise;
    expect(await exited).toBe(0);
    expect(stderr).not.toContain('"level":"error"');
    expect(
      await runtime.db.query.emailMessages.findMany({
        columns: { status: true, providerMessageId: true },
        where: { userId: user.id },
      }),
    ).toStrictEqual([{ status: "sent", providerMessageId: "node-background-provider" }]);
  } finally {
    release.resolve();
    child.kill("SIGTERM");
    await exited;
    await new Promise<void>((resolve, reject) =>
      provider.close((error) => (error ? reject(error) : resolve())),
    );
    await runtime.pool.end();
  }
});
