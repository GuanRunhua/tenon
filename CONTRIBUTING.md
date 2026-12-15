# Contributing

## Branches and worktrees

- `main` is the integration branch. Name branches `<type>/<short-description>`, such as `feat/user-disable`. `<type>` is one of the [commit types](#commits) for the branch's main change: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore` or `ci`. Never use an agent or tool name as the prefix, such as `codex/`, `claude/` or `cursor/`. Rename a branch that a tool created with such a prefix (`git branch -m <type>/<short-description>`) before it is pushed or merged. Below, `<slug>` is the branch name with `/` replaced by `-`, and `<db-slug>` is `<slug>` with `-` replaced by `_`.
- Use a worktree only when the user asks for one. When a task that will produce commits starts while the current branch has uncommitted changes (`git status --porcelain` prints anything), ask whether to use a worktree. Otherwise branch in the main checkout with `git switch -c <branch>`. Either way, work reaches `main` only through [the merge below](#merge-and-clean-up).
- A worktree holds one task on one branch. Create worktrees beside the repository at `../<repository directory>.worktrees/<slug>`, never inside it, so tools that index the repository see only the main checkout.
- One agent writes in a worktree at a time; read-only reviewers may share it. Parallel work gets its own worktree.
- Preserve other contributors' work and the changes in other worktrees.

### Create a worktree

```sh
# From the main checkout
wt="../$(basename "$PWD").worktrees/<slug>"
git worktree add "$wt" -b <branch> main
cd "$wt"

# From the new worktree
main="$(git worktree list --porcelain | sed -n '1s/^worktree //p')"
pnpm install --frozen-lockfile
cp "$main/apps/api/.env.local" apps/api/.env.local
```

The default ports in the [README](README.md) belong to the main checkout; every checkout running at the same time needs its own unused API port, Admin port and database. In `apps/api/.env.local`, set `PORT`, `BETTER_AUTH_URL` (this worktree's Admin origin) and `DATABASE_URL` (database `tenon_<db-slug>`). In `apps/admin/.env.local`, set `ADMIN_PORT` and `API_PROXY_TARGET` (this worktree's API origin). For local Wrangler development, copy and adjust `apps/api/.dev.vars` the same way. Then prepare the database:

```sh
createdb --maintenance-db="<main checkout DATABASE_URL>" tenon_<db-slug>
pnpm build:packages
pnpm --filter api db:migrate
pnpm --filter api db:seed
```

### Keep up with main

Rebase the branch onto `main` from its worktree. When both added migrations, delete the branch's unmerged migrations, regenerate them with `pnpm --filter api db:generate`, and recreate the worktree database. Migrations already on `main` stay unchanged.

### Merge and clean up

During early development, changes reach `main` by a local merge; a GitHub pull request is opened only when the user asks for one.

1. On the branch (in its worktree, if it has one), pass the [local checks](#local-checks).
2. With explicit merge authorization, rebase the branch onto `main`, shape its commits by the [commit rules](#commits), and fast-forward `main` from the main checkout with `git merge --ff-only <branch>`. Pushing `main` needs its own push authorization.
3. When the user asks for a pull request instead: with explicit push authorization, push the branch and open a pull request targeting `main`; after review and explicit merge authorization, squash-merge it and update local `main` with `git pull --ff-only`.
4. Merge authorization covers removing the worktree and its database. Keep the merged branch: with fast-forward merges, it is the record of where the change ends on `main`. Stop the processes running in the worktree first (dev servers, language servers, index daemons), and ask before stopping any you did not start.

```sh
git worktree remove "<worktree path>"
dropdb --maintenance-db="<main checkout DATABASE_URL>" tenon_<db-slug>
```

To abandon a worktree, list its uncommitted changes and unmerged commits, and remove it only after confirmation.

## Commits

- Commit messages and PR titles use Conventional Commits: `<type>: <description>`, with type `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf` or `ci`.
- Scope each commit to the authorized task. Keep local environment files and unrelated changes out.
- A branch reaches `main` as one or more commits. Each code commit (`feat`, `fix`, `refactor`, `perf`, `test`) is a complete change that can be reverted alone and passes the local checks; documentation and configuration that only it needs, such as a lint rule it satisfies, stay in it. Remaining documentation and configuration changes (`docs`, `chore`, `ci`) share one commit. Squash in-progress commits, such as review fixes, into the commit they belong to.

## Pull requests

When the user asks for one:

- Rebase-merge a pull request whose commits follow the [commit rules](#commits); squash-merge one that still holds in-progress commits.
- Describe what changed, why, how it was verified and what remains unverified.
- For a public-contract change after the first production release, state its compatibility impact and release order, following the [compatibility rules](docs/coding-standards/api-design.md#compatibility).
- Update the owning document in the same PR as a rule or architecture change. Deployment verification limits live in [deploy/README.md](deploy/README.md).

## Local checks

- Intermediate commits run the affected checks ([test execution](docs/coding-standards/testing.md#execution)); `pnpm check` runs once at task closeout and again before push or merge when code changed since. API tests need an exported `DATABASE_URL` ([checks and builds](README.md#checks-and-builds)). Build, deployment or Worker changes also need `pnpm build` (Admin, API Node/Worker builds and the API output-config Wrangler dry run) and the Admin Wrangler dry run ([Cloudflare build validation](deploy/README.md#cloudflare-build-validation)).
- A Vite+ pre-commit hook ([`.vite-hooks/pre-commit`](.vite-hooks/pre-commit)) fixes format and lint on staged files and typechecks every workspace. Enable it once per clone with `pnpm exec vp hooks enable`; worktrees share the setting. It does not replace `pnpm check`.
- By the owner's decision, `main` has no CI, Dependabot, PR-title automation or branch protection. Report the checks you actually ran, and treat no remote check as required.
- Only the long-lived `demo` branch runs CI: [`.github/workflows/demo.yml`](.github/workflows/demo.yml) runs `pnpm check` against PostgreSQL 18 on every push to `demo`, then waits for the owner's approval to [release the public demo](deploy/README.md#automatic-release). A passing run does not replace the local checks above.

## Authorization

- Commit, push, publish or deploy only after the user explicitly permits that action; permission to commit does not authorize a push. Draft a commit message and file list only when the user asks for a commit.
