# Contributing

## Branches and worktrees

- `main` is the integration branch. Name branches `<type>/<short-description>`, such as `feat/user-disable`. Below, `<slug>` is the branch name with `/` replaced by `-`, and `<db-slug>` is `<slug>` with `-` replaced by `_`.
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

Changes reach `main` through GitHub pull requests.

1. In the worktree, pass the [local checks](#local-checks).
2. With explicit push authorization, push the branch and open a pull request targeting `main`. After review and explicit merge authorization, squash-merge the pull request and update local `main` with `git pull --ff-only`.
3. That authorization covers removing the worktree, its branch and its database. Stop the processes running in the worktree first (dev servers, language servers, index daemons), and ask before stopping any you did not start.

```sh
git worktree remove "<worktree path>"
git branch -D <branch>
dropdb --maintenance-db="<main checkout DATABASE_URL>" tenon_<db-slug>
```

To abandon a worktree, list its uncommitted changes and unmerged commits, and remove it only after confirmation.

## Commits

- Commit messages and PR titles use Conventional Commits: `<type>: <description>`, with type `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf` or `ci`.
- Scope each commit to the authorized task. Keep local environment files and unrelated changes out.

## Pull requests

- Prefer squash merges, so each PR becomes one coherent commit on `main`.
- Describe what changed, why, how it was verified and what remains unverified.
- For a public-contract change after the first production release, state its compatibility impact and release order, following the [compatibility rules](docs/coding-standards/api-design.md#compatibility).
- Update the owning document in the same PR as a rule or architecture change. Deployment verification limits live in [deploy/README.md](deploy/README.md).

## Local checks

- Run `pnpm check` before committing or pushing; API tests need an exported `DATABASE_URL` ([checks and builds](README.md#checks-and-builds)). Build, deployment or Worker changes also need `pnpm build` (Admin, API Node/Worker builds and the API output-config Wrangler dry run) and the Admin Wrangler dry run ([Cloudflare build validation](deploy/README.md#cloudflare-build-validation)).
- By the owner's decision, this repository has no Git hooks, CI, Dependabot, PR-title automation or branch protection. Report the checks you actually ran, and treat no remote check as required.

## Authorization

- Commit, push, publish or deploy only after the user explicitly permits that action; permission to commit does not authorize a push. Draft a commit message and file list only when the user asks for a commit.
