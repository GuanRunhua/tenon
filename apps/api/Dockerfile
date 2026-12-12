FROM node:26.10.0-slim AS base
WORKDIR /app
RUN npm install --global pnpm@12.8.1

FROM base AS pruner
RUN npm install --global turbo@2.11.6
COPY . .
RUN turbo prune api --docker --use-gitignore --out-dir=/pruned

FROM base AS build
COPY --from=pruner /pruned/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=pruner /pruned/full/ .
# Build tools run only in this stage; each runtime consumes JavaScript artifacts.
COPY --from=pruner /app/tsconfig.base.json /app/vite.config.ts ./
RUN pnpm build:packages && pnpm --filter api build:node

FROM base AS dependencies
COPY --from=pruner /pruned/json/ .
RUN pnpm install --frozen-lockfile --prod
COPY --from=build /app/apps/api/dist/node/ ./apps/api/dist/node/
COPY --from=build /app/packages/exceptions/dist/ ./packages/exceptions/dist/
COPY --from=build /app/packages/contracts/dist/ ./packages/contracts/dist/
COPY --from=build /app/packages/email-templates/dist/ ./packages/email-templates/dist/

FROM node:26.10.0-slim AS runtime
ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app
# Preserve production workspace links without copying application source or build tools.
COPY --from=dependencies --chown=node:node /app/ .
USER node
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node", "--enable-source-maps", "dist/node/demo-node.mjs"]
