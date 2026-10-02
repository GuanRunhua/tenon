# Contributing

## Branches and worktrees

- Use an isolated feature branch and worktree for each piece of work. `main` is the integration branch.
- Name branches `<type>/<short-description>`, such as `feat/user-disable`.
- Preserve other contributors' work and the changes in other worktrees.

## Commits

- Commit messages and PR titles use Conventional Commits: `<type>: <description>`, with type `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf` or `ci`.
- Scope each commit to the authorized task. Keep local environment files and unrelated changes out.

## Pull requests

- Prefer squash merges, so each PR becomes one coherent commit on `main`.
- Describe what changed, why, how it was verified and what remains unverified.
- For a public-contract change, state its compatibility impact and release order, following the [compatibility rules](docs/coding-standards/api-design.md#compatibility).
- Update the owning document in the same PR as a rule or architecture change. Deployment verification limits live in [deploy/README.md](deploy/README.md).

## Local checks

- Run `pnpm check` before committing or pushing; API tests need an exported `DATABASE_URL` ([checks and builds](README.md#checks-and-builds)). Build, deployment or Worker changes also need `pnpm build` (the Admin build and the API Wrangler dry run) and the Admin Wrangler dry run ([Cloudflare build validation](deploy/README.md#cloudflare-build-validation)).
- By the owner's decision, this repository has no Git hooks, CI, Dependabot, PR-title automation or branch protection. Report the checks you actually ran, and treat no remote check as required.

## Authorization

- Commit authorization does not authorize a push. Push, publish or deploy only after explicit confirmation.
