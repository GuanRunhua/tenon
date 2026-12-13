import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Run the real CLI against disposable assets, a local Git stub and a recording Wrangler. No network.
await test("demo release is pinned, offline by default and publishes only the explicitly approved stage", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tenon-release-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, "demo");
  const receipt = join(dir, "release.json");
  const record = join(dir, "deploy.json");
  const sha = "a".repeat(40);
  const script = join(root, "scripts/release-demo.mjs");
  for (const folder of [
    "scripts",
    "apps/api/dist/worker",
    "apps/admin/dist/client",
    "apps/api/node_modules/wrangler/bin",
    "apps/admin/node_modules/wrangler/bin",
  ]) {
    mkdirSync(join(root, folder), { recursive: true });
  }
  copyFileSync(new URL("./release-demo.mjs", import.meta.url), script);
  writeFileSync(
    join(dir, "git"),
    `#!/bin/sh
case "$1" in
  branch) printf '%s' "\${BRANCH:-demo}" ;;
  rev-parse) if test -f ../moved-head; then cat ../moved-head; else printf '%s' "\${COMMIT:-${sha}}"; fi ;;
  status) printf '%s' "$DIRTY" ;;
  merge-base) test "$3" = "${"b".repeat(40)}" ;;
  *) exit 2 ;;
esac\n`,
    { mode: 0o700 },
  );
  // Fake only the build process. The CLI must run it before it can attest any output.
  writeFileSync(
    join(dir, "pnpm"),
    `#!/bin/sh
set -e
test "$1" = build && test "$TURBO_FORCE" = true && test -z "$CLOUDFLARE_API_TOKEN" || exit 3
if test -n "$FAIL_BUILD"; then exit 4; fi
printf '%s' 'tenon-demo-preferences-v1' > apps/admin/dist/client/demo.js
if test -n "$MOVE_HEAD"; then printf '%s' "$MOVE_HEAD" > ../moved-head; fi
`,
    { mode: 0o700 },
  );
  const worker = join(root, "apps/api/dist/worker/index.js");
  writeFileSync(worker, 'export default createWorker("demo"); // DEMO_ACTOR_ID');
  mkdirSync(join(root, "apps/api/dist/worker/.vite"));
  writeFileSync(join(root, "apps/api/dist/worker/.vite/manifest.json"), "{}");
  const asset = join(root, "apps/admin/dist/client/demo.js");
  writeFileSync(asset, "tenon-demo-preferences-v1");
  writeFileSync(
    join(root, "apps/api/dist/worker/wrangler.json"),
    JSON.stringify({
      main: "index.js",
      no_bundle: true,
      compatibility_date: "2026-10-01",
      compatibility_flags: ["nodejs_compat"],
    }),
  );
  writeFileSync(join(root, "apps/admin/dist/client/index.html"), "<html>demo</html>");
  for (const stage of ["api", "admin"]) {
    writeFileSync(
      join(root, `apps/${stage}/node_modules/wrangler/bin/wrangler.js`),
      `const fs=require('node:fs');if(process.argv[2]!=='deploy'||process.argv[3]!=='--config'||process.env.DATABASE_URL||fs.existsSync('api/.dev.vars')) process.exit(2);fs.copyFileSync(process.argv[4],${JSON.stringify(record)});`,
    );
  }
  // The stub records every attempted upload without access to the operator environment.
  const run = (args, env = {}) =>
    spawnSync(process.execPath, [script, ...args], {
      cwd: root,
      encoding: "utf8",
      env: {
        PATH: dir + ":" + process.env.PATH,
        HOME: dir,
        DATABASE_URL: "must-not-be-forwarded",
        CLOUDFLARE_API_TOKEN: "test-only",
        ...env,
      },
    });
  assert.equal(run(["fingerprint"]).status, 1);
  writeFileSync(asset, "old bundle");
  const built = run(["build"]);
  assert.equal(built.status, 0, built.stderr);
  const fingerprint = run(["fingerprint"]);
  assert.equal(fingerprint.stdout, built.stdout);
  assert.equal(fingerprint.status, 0, fingerprint.stderr);
  writeFileSync(join(root, "apps/api/dist/worker/.dev.vars"), "LOCAL_ONLY=fixture");
  const preview = run(["fingerprint"]);
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(preview.stdout, fingerprint.stdout);
  const plan = {
    ...JSON.parse(fingerprint.stdout),
    mainCommit: "b".repeat(40),
    origin: "https://tenon-demo.itechhub.dev",
    database: "tenon_demo",
    apiWorker: "demo-api",
    adminWorker: "demo-admin",
    accountId: "1".repeat(32),
    hyperdriveId: "2".repeat(32),
    previousHyperdriveId: "3".repeat(32),
    runtimeRoleRestricted: true,
    proceduresReviewed: true,
    cacheDisabled: true,
    mailDisabled: true,
    freeTier: true,
    isolatedData: true,
    readOnlyVerified: true,
    routesVerified: true,
    fallback: "maintenance",
    apiSecrets: ["BETTER_AUTH_SECRET"],
    maintenanceActive: true,
    oldIngressClosed: true,
  };
  // Each case replaces only one operator attestation or target.
  const save = (changes = {}) => writeFileSync(receipt, JSON.stringify({ ...plan, ...changes }));
  save();
  assert.equal(run([]).status, 1);
  const check = ["check", receipt];
  const checked = run(check);
  assert.equal(checked.status, 0, checked.stderr);
  const { releaseFingerprint } = JSON.parse(checked.stdout);
  assert.match(releaseFingerprint, /^[0-9a-f]{64}$/);
  assert.notEqual(releaseFingerprint, plan.sha256);
  const approve = ["api", receipt, `--approve-api=${releaseFingerprint}`];
  const admin = ["admin", receipt, `--approve-admin=${releaseFingerprint}`];
  const verified = { verifiedApiCommit: sha, verifiedApiFingerprint: releaseFingerprint };
  for (const args of [
    ["deploy", receipt],
    ["api", receipt],
    ["api", receipt, `--approve-api=${sha}`],
    ["api", receipt, `--approve-api=${plan.sha256}`],
    admin,
  ]) {
    assert.equal(run(args).status, 1);
  }
  for (const env of [
    { DIRTY: " M changed" },
    { BRANCH: "main" },
    { EMAIL_PROVIDER: "log" },
    { CLOUDFLARE_API_TOKEN: "" },
  ]) {
    assert.equal(run(approve, env).status, 1);
  }
  for (const changes of [
    { demoCommit: "moved" },
    { mainCommit: "c".repeat(40) },
    { origin: "https://example.test" },
    { database: "tenon" },
    { hyperdriveId: plan.previousHyperdriveId },
    { hyperdriveId: "0".repeat(32) },
    { runtimeRoleRestricted: false },
    { proceduresReviewed: false },
    { cacheDisabled: false },
    { mailDisabled: false },
    { freeTier: false },
    { readOnlyVerified: false },
    { isolatedData: false },
    { oldIngressClosed: false },
    { routesVerified: false },
    { maintenanceActive: false },
    { apiSecrets: ["BETTER_AUTH_SECRET", "RESEND_API_KEY"] },
    { fallback: "old" },
  ]) {
    save(changes);
    assert.equal(run(approve).status, 1, JSON.stringify(changes));
  }
  assert.equal(existsSync(record), false);
  save();
  const published = run(approve);
  assert.equal(published.status, 0, published.stderr);
  assert.equal(JSON.parse(published.stdout).releaseFingerprint, releaseFingerprint);
  const config = JSON.parse(readFileSync(record, "utf8"));
  assert.equal(config.vars.APP_COMMIT, sha);
  assert.equal(config.hyperdrive[0].id, plan.hyperdriveId);
  assert.equal(config.vars.EMAIL_PROVIDER, undefined);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  save({ verifiedApiCommit: sha, verifiedApiFingerprint: plan.sha256 });
  assert.equal(run(admin).status, 1);
  save(verified);
  assert.equal(run(admin).status, 0);
  assert.equal(JSON.parse(readFileSync(record, "utf8")).name, plan.adminWorker);
  const changedTargets = [
    { apiWorker: plan.adminWorker, adminWorker: plan.apiWorker },
    { accountId: "4".repeat(32) },
    { hyperdriveId: "5".repeat(32) },
    { apiWorker: "demo-other-api" },
    { adminWorker: "demo-other-admin" },
    { previousHyperdriveId: "6".repeat(32) },
  ];
  rmSync(record);
  for (const change of changedTargets) {
    save(change);
    const updated = run(check);
    assert.equal(updated.status, 0, updated.stderr);
    const changedFingerprint = JSON.parse(updated.stdout).releaseFingerprint;
    assert.notEqual(changedFingerprint, releaseFingerprint);
    assert.equal(run(approve).status, 1);
    save({ ...verified, ...change });
    assert.equal(run(check).status, 1);
    assert.equal(run(admin).status, 1);
    // A new Admin approval cannot replace verification of the API on that target.
    assert.equal(run(["admin", receipt, `--approve-admin=${changedFingerprint}`]).status, 1);
  }
  assert.equal(existsSync(record), false);

  const later = { COMMIT: "d".repeat(40) };
  save({ demoCommit: later.COMMIT });
  for (const args of [["fingerprint"], check, approve, admin]) {
    const stale = run(args, later);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /build does not match/);
  }
  save(verified);
  writeFileSync(asset, "tenon-demo-preferences-v1 changed");
  assert.equal(run(["fingerprint"]).status, 1);
  assert.equal(run(admin).status, 1);
  writeFileSync(asset, "ordinary");
  assert.equal(run(["fingerprint"]).status, 1);
  writeFileSync(asset, "tenon-demo-preferences-v1");
  writeFileSync(worker, 'export default createWorker("standard"); // DEMO_ACTOR_ID');
  assert.equal(run(["fingerprint"]).status, 1);
  assert.equal(run(admin).status, 1);
  writeFileSync(worker, 'export default createWorker("demo"); // DEMO_ACTOR_ID');
  assert.equal(run(["fingerprint"]).status, 0);
  const dirty = run(["build"], { DIRTY: " M changed" });
  assert.equal(dirty.status, 0, dirty.stderr);
  assert.equal(JSON.parse(dirty.stdout).clean, false);
  assert.equal(run(["fingerprint"]).status, 1);
  assert.equal(run(check).status, 1);
  assert.equal(run(["build"]).status, 0);
  assert.equal(run(["build"], { FAIL_BUILD: "1" }).status, 1);
  assert.equal(run(check).status, 1);
  assert.equal(run(["build"], { MOVE_HEAD: later.COMMIT }).status, 1);
  rmSync(join(dir, "moved-head"));
  assert.equal(run(["fingerprint"]).status, 1);
  assert.equal(run(["build"]).status, 0);
  assert.equal(run(check).status, 0);
  assert.equal(existsSync(record), false);
  writeFileSync(join(root, "apps/admin/dist/client/.env"), "not a real secret");
  assert.equal(run(["fingerprint"]).status, 1);
});
