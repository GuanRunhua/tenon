import { spawn } from "node:child_process";

const commands = process.argv.slice(2);
if (commands.length === 0) {
  console.error("Usage: node scripts/run-parallel.mjs <command> [<command>...]");
  process.exitCode = 1;
} else {
  const isPosix = process.platform !== "win32";
  const activeChildren = new Set();
  let receivedSignal = null;

  function killTree(child, signal) {
    if (child.pid === undefined) {
      return;
    }
    if (isPosix) {
      try {
        process.kill(-child.pid, signal);
        return;
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "ESRCH") {
          return;
        }
      }
    }
    if (child.exitCode === null && child.signalCode === null) {
      child.kill(signal);
    }
  }

  function handleSignal(signal) {
    if (receivedSignal === null) {
      receivedSignal = signal;
    }
    for (const child of activeChildren) {
      killTree(child, signal);
    }
  }

  process.on("SIGINT", handleSignal);
  process.on("SIGTERM", handleSignal);

  function labelFor(command, index) {
    const trimmed = command.trim();
    const scriptMatch = /(?:^|\s)scripts\/([^\s.]+)\.mjs\b/.exec(trimmed);
    if (scriptMatch?.[1]) {
      return scriptMatch[1];
    }
    const parts = trimmed.split(/\s+/);
    if (parts[0] === "pnpm" && parts[1]) {
      return parts[1];
    }
    if (parts[0] === "vp" && parts[1]) {
      return `vp ${parts[1]}`;
    }
    return `task-${index + 1}`;
  }

  function pipeLines(stream, target, prefix) {
    let buffer = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        target.write(`${prefix}${line}\n`);
      }
    });
    stream.on("end", () => {
      if (buffer.length > 0) {
        target.write(`${prefix}${buffer}\n`);
        buffer = "";
      }
    });
  }

  function runCommand(command, index) {
    const label = labelFor(command, index);
    const prefix = `[${label}] `;
    return new Promise((resolve) => {
      const child = spawn(command, {
        shell: true,
        detached: isPosix,
        stdio: ["ignore", "pipe", "pipe"],
      });
      activeChildren.add(child);
      pipeLines(child.stdout, process.stdout, prefix);
      pipeLines(child.stderr, process.stderr, prefix);

      let settled = false;
      function finish(result) {
        if (settled) {
          return;
        }
        settled = true;
        activeChildren.delete(child);
        if (result.code !== 0 || result.signal) {
          const reason = result.signal ? `signal ${result.signal}` : `exit ${result.code}`;
          process.stderr.write(`${prefix}Command failed (${reason}): ${command}\n`);
        }
        resolve(result);
      }

      child.once("error", (error) => {
        process.stderr.write(`${prefix}${error.message}\n`);
        finish({ command, label, code: 1, signal: null });
      });
      child.once("close", (code, signal) => {
        finish({ command, label, code: code ?? (signal ? 1 : 0), signal });
      });
    });
  }

  const results = await Promise.all(commands.map((command, index) => runCommand(command, index)));
  process.off("SIGINT", handleSignal);
  process.off("SIGTERM", handleSignal);

  const failures = results.filter((result) => result.code !== 0 || result.signal !== null);
  if (receivedSignal) {
    process.exitCode = receivedSignal === "SIGINT" ? 130 : 143;
  } else if (failures.length > 0) {
    const firstCode = failures.find((result) => result.code > 0)?.code ?? 1;
    process.exitCode = firstCode;
  }
}
