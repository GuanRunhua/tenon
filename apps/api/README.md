# API development

## Local development

Use Node 26 and the root-pinned pnpm version. PostgreSQL 18 must provide a dedicated application database; tests additionally require permission to create and drop databases.

Copy `.env.example` to `.env.local` in this directory and set the application database URL. The example secret is deliberately empty and configuration validation rejects it. Generate a random secret and paste it into the ignored environment file:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Then run from the repository root:

```sh
pnpm build:packages
pnpm --filter api db:migrate
pnpm --filter api db:seed
pnpm exec turbo watch dev --filter=api
```

## Reference

- [Runtime and configuration](../../docs/api/runtime.md)
- [Database workflow](../../docs/api/database-workflow.md)
- [Regression checks](../../docs/api/regression-checks.md)
- [Rules for changing the API](AGENTS.md)
