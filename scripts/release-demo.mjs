import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const WORKER_OUTPUT = join(ROOT, "apps/api/dist/worker");
const ORIGIN = "https://tenon-demo.itechhub.dev";
const ACTOR = "de000000-0000-4000-8000-000000000001";

// Stop before invoking Wrangler. Never echo manifest contents or environment values.
function requireCheck(ok, reason) {
  if (!ok) {
    throw new Error(reason);
  }
}

// Include file names and lengths so two layouts cannot hash as the same concatenation.
function stageFiles(source, destination, digest) {
  mkdirSync(destination, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name, "en"),
  )) {
    // The Cloudflare plugin emits preview bindings beside the Worker. Never read or stage them.
    if (source === WORKER_OUTPUT && entry.isFile() && entry.name === ".dev.vars") {
      continue;
    }
    if (entry.isDirectory() && entry.name === ".vite") {
      continue;
    }
    const from = join(source, entry.name);
    const to = join(destination, entry.name);
    requireCheck(
      !entry.name.startsWith(".") && !/\.(?:pem|key|env|map)$/i.test(entry.name),
      "Unsafe file in build output",
    );
    if (entry.isDirectory()) {
      stageFiles(from, to, digest);
      continue;
    }
    requireCheck(entry.isFile(), "Build output must contain only regular files");
    const bytes = readFileSync(from);
    digest.update(JSON.stringify([relative(ROOT, from), bytes.length])).update(bytes);
    writeFileSync(to, bytes);
  }
}

// A release is tied to the reviewed Git revision, the exact staged bytes and an external operational receipt.
function verify(plan, sha, fingerprint, action) {
  requireCheck(
    plan.demoCommit === sha && plan.sha256 === fingerprint,
    "Commit or build fingerprint changed",
  );
  requireCheck(
    /^[0-9a-f]{40}$/.test(plan.mainCommit) && plan.mainCommit !== sha,
    "Missing integration commit",
  );
  execFileSync("git", ["merge-base", "--is-ancestor", plan.mainCommit, sha], { cwd: ROOT });
  requireCheck(
    plan.runtimeRoleRestricted === true && plan.proceduresReviewed === true,
    "Review database grants and the operation inventory",
  );
  requireCheck(
    plan.origin === ORIGIN && plan.database === "tenon_demo",
    "Unexpected release target",
  );
  for (const id of [plan.accountId, plan.hyperdriveId]) {
    requireCheck(/^(?!0{32}$)[0-9a-f]{32}$/.test(id), "Missing or placeholder binding");
  }
  for (const name of [plan.apiWorker, plan.adminWorker]) {
    requireCheck(
      typeof name === "string" &&
        name.length <= 63 &&
        /(?:^|-)demo(?:-|$)/.test(name) &&
        /^[a-z0-9-]+$/.test(name),
      "Worker must be a dedicated demo target",
    );
  }
  requireCheck(
    plan.apiWorker !== plan.adminWorker &&
      plan.hyperdriveId !== plan.previousHyperdriveId &&
      /^(?!0{32}$)[0-9a-f]{32}$/.test(plan.previousHyperdriveId),
    "Targets must be distinct from each other and from the old database binding",
  );
  requireCheck(
    plan.cacheDisabled === true && plan.mailDisabled === true && plan.freeTier === true,
    "Caching, mail or quota checks incomplete",
  );
  requireCheck(
    plan.isolatedData === true &&
      plan.readOnlyVerified === true &&
      plan.routesVerified === true &&
      plan.fallback === "maintenance",
    "Missing data, read-only, routing or maintenance evidence",
  );
  requireCheck(
    Array.isArray(plan.apiSecrets) &&
      plan.apiSecrets.length === 1 &&
      plan.apiSecrets[0] === "BETTER_AUTH_SECRET",
    "Unexpected Worker secrets",
  );
  if (action !== "check") {
    requireCheck(
      plan.maintenanceActive === true && plan.oldIngressClosed === true,
      "Close old ingress and put the site in maintenance first",
    );
  }
  if (action === "admin") {
    requireCheck(
      plan.verifiedApiCommit === sha && plan.verifiedApiFingerprint === fingerprint,
      "Verify the API before publishing Admin",
    );
  }
}

// Upload one stage at a time, from an isolated directory with no local config or inherited mail variables.
function publish(action, plan, sha, directory, generated) {
  const api = action === "api";
  const name = api ? plan.apiWorker : plan.adminWorker;
  const config = {
    name,
    account_id: plan.accountId,
    compatibility_date: generated.compatibility_date,
    workers_dev: false,
    preview_urls: false,
    keep_vars: false,
    ...(api
      ? {
          main: "./api/index.js",
          base_dir: "./api",
          no_bundle: true,
          compatibility_flags: generated.compatibility_flags,
          rules: generated.rules,
          find_additional_modules: generated.find_additional_modules,
          hyperdrive: [{ binding: "HYPERDRIVE", id: plan.hyperdriveId }],
          vars: {
            APP_ENV: "production",
            APP_VERSION: `demo-${sha.slice(0, 12)}`,
            APP_COMMIT: sha,
            DEMO_ACTOR_ID: ACTOR,
            BETTER_AUTH_URL: ORIGIN,
            TRUSTED_IP_HEADER: "cf-connecting-ip",
            LOG_LEVEL: "info",
          },
        }
      : { assets: { directory: "./admin", not_found_handling: "single-page-application" } }),
  };
  const configFile = join(directory, "wrangler.json");
  writeFileSync(configFile, JSON.stringify(config));
  requireCheck(
    process.env.CLOUDFLARE_API_TOKEN,
    "Supply the approved Cloudflare token outside the repository",
  );
  execFileSync(
    process.execPath,
    [
      join(ROOT, `apps/${action}/node_modules/wrangler/bin/wrangler.js`),
      "deploy",
      "--config",
      configFile,
    ],
    {
      cwd: directory,
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
        CLOUDFLARE_ACCOUNT_ID: plan.accountId,
        WRANGLER_SEND_METRICS: "false",
        CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
      },
    },
  );
}

// Fingerprinting is local and never authorizes a release, including for an uncommitted development build.
function run(directory) {
  const [action = "check", receipt, approval, ...extra] = process.argv.slice(2);
  requireCheck(
    ["fingerprint", "check", "api", "admin"].includes(action) && extra.length === 0,
    "Expected fingerprint, check, api or admin",
  );
  // Read the checkout itself rather than trusting version labels in the operator receipt.
  const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
  requireCheck(git("branch", "--show-current") === "demo", "Not the demo branch");
  const sha = git("rev-parse", "HEAD");
  const clean = !git("status", "--porcelain");
  requireCheck(clean || action === "fingerprint", "Demo checkout is dirty");
  for (const key of [
    "EMAIL_PROVIDER",
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "RESEND_WEBHOOK_SECRET",
    "RESEND_DEBUG",
  ]) {
    requireCheck(!process.env[key], "Remove email configuration");
  }
  const digest = createHash("sha256");
  stageFiles(WORKER_OUTPUT, join(directory, "api"), digest);
  stageFiles(join(ROOT, "apps/admin/dist/client"), join(directory, "admin"), digest);
  const generated = JSON.parse(readFileSync(join(directory, "api/wrangler.json"), "utf8"));
  requireCheck(
    Object.keys(generated.vars ?? {}).every(
      (name) => name === "TRUSTED_IP_HEADER" || name === "LOG_LEVEL",
    ),
    "Unexpected Worker variables",
  );
  requireCheck(
    generated.no_bundle &&
      ["index.js", "./index.js"].includes(generated.main) &&
      generated.compatibility_flags?.includes("nodejs_compat"),
    "Not a built API Worker",
  );
  const worker = readFileSync(join(directory, "api/index.js"), "utf8");
  requireCheck(
    worker.includes('createWorker("demo")') && worker.includes("DEMO_ACTOR_ID"),
    "API demo guard is missing",
  );
  const admin = join(directory, "admin");
  requireCheck(
    readdirSync(admin, { recursive: true }).some(
      (file) =>
        file.endsWith(".js") &&
        readFileSync(join(admin, file), "utf8").includes("tenon-demo-preferences-v1"),
    ),
    "Not a demo Admin build",
  );
  requireCheck(
    readFileSync(join(directory, "admin/index.html"), "utf8").includes("<html"),
    "Admin shell is missing",
  );
  const fingerprint = digest.digest("hex");
  console.log(JSON.stringify({ demoCommit: sha, sha256: fingerprint, clean }));
  if (action === "fingerprint") {
    return;
  }
  requireCheck(
    receipt && relative(ROOT, resolve(receipt)).startsWith(`..${sep}`),
    "Provide an external release receipt",
  );
  const plan = JSON.parse(readFileSync(receipt, "utf8"));
  requireCheck(plan && typeof plan === "object" && !Array.isArray(plan), "Invalid release receipt");
  verify(plan, sha, fingerprint, action);
  if (action === "check") {
    return;
  }
  requireCheck(
    approval === `--approve-${action}=${sha}`,
    "Explicit stage approval for this commit is required",
  );
  publish(action, plan, sha, directory, generated);
}

const directory = mkdtempSync(join(tmpdir(), "tenon-release-"));
try {
  run(directory);
} catch (error) {
  console.error(error instanceof SyntaxError ? "Invalid release JSON" : error.message);
  process.exitCode = 1;
} finally {
  rmSync(directory, { recursive: true, force: true });
}
