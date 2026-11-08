import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Runs one Vite+ check on the files this branch changed since it left main: committed, staged,
// unstaged or untracked. Git separates the names with NUL, so no shell splits the list, and the
// count is printed so an empty list is visible rather than a silent pass.
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const COMMANDS = {
  lint: { args: ["lint", "--deny-warnings"], pattern: /\.[cm]?[jt]sx?$/ },
  format: {
    args: ["fmt", "--write"],
    pattern: /\.(?:[cm]?[jt]sx?|json|jsonc|md|css|ya?ml|html)$/,
  },
};

const name = process.argv[2];
const command = COMMANDS[name];
if (!command) {
  console.error("Usage: node scripts/run-on-changed.mjs lint|format");
  process.exit(2);
}
const base = runGit(["merge-base", "HEAD", "main"]).trim();
const files = [
  ...new Set([
    ...runGit(["diff", "-z", "--name-only", "--diff-filter=ACMR", base]).split("\0"),
    ...runGit(["ls-files", "-z", "--others", "--exclude-standard"]).split("\0"),
  ]),
].filter((file) => command.pattern.test(file) && existsSync(join(ROOT, file)));
if (files.length === 0) {
  console.log(`No changed files to ${name} since main.`);
  process.exit(0);
}
console.log(`Running ${name} on ${files.length} changed file(s) since main.`);
const vp = fileURLToPath(new URL("./bin/vp", import.meta.resolve("vite-plus/package.json")));
const result = spawnSync(process.execPath, [vp, ...command.args, ...files], {
  cwd: ROOT,
  stdio: "inherit",
});
process.exit(result.status ?? 1);

// Fails loudly, so a missing main branch never turns into an empty file list.
function runGit(args) {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (result.status !== 0) {
    console.error(`git ${args.join(" ")} failed:\n${result.stderr}`);
    process.exit(2);
  }
  return result.stdout;
}
