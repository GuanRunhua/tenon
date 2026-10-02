FROM node:26.10.0-slim AS base
WORKDIR /app
RUN npm install --global pnpm@12.8.1

FROM base AS pruner
RUN npm install --global turbo@2.11.6
COPY . .
RUN turbo prune api --docker --use-gitignore --out-dir=/pruned

FROM base AS dependencies
COPY --from=pruner /pruned/json/ .
RUN pnpm install --frozen-lockfile --prod
COPY --from=pruner /pruned/full/ .

FROM node:26.10.0-slim AS runtime
ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app
# Preserve pnpm links and the real workspace paths for Node's TypeScript loader.
COPY --from=dependencies --chown=node:node /app/ .
USER node
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node", "src/node.ts"]
