FROM node:26.10.0-slim AS base
WORKDIR /app
RUN npm install --global pnpm@12.8.1

FROM base AS pruner
RUN npm install --global turbo@2.11.6
COPY . .
RUN turbo prune admin --docker --use-gitignore --out-dir=/pruned

FROM base AS build
COPY --from=pruner /pruned/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=pruner /pruned/full/ .
# turbo prune does not copy the root TypeScript configuration.
COPY --from=pruner /app/tsconfig.base.json ./tsconfig.base.json
RUN pnpm exec turbo run build --filter=admin

FROM caddy:2.11.4-alpine AS runtime
COPY apps/admin/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/admin/dist/client/ /srv/
EXPOSE 80
