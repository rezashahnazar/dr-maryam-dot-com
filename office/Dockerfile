# The clinic app for a computer in the office. Built from the top of the repository.
FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml* ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV CLINIC_HUB=1 NEXT_TELEMETRY_DISABLED=1
# No database is connected while building. The migrations run when the app starts.
RUN pnpm build && pnpm prune --prod --ignore-scripts

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production CLINIC_HUB=1 CLINICAL_RECORDS=on NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/migrations ./migrations
COPY --from=build --chown=node:node /app/package.json /app/next.config.ts /app/tsconfig.json ./
USER node
EXPOSE 3000
CMD ["sh", "-c", "node_modules/.bin/tsx src/lib/migrate.ts && exec node_modules/.bin/next start"]
