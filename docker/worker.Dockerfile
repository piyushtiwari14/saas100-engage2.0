FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/worker/package.json apps/worker/
COPY packages/db/package.json packages/db/
COPY packages/channels/package.json packages/channels/
COPY packages/ai/package.json packages/ai/
COPY packages/ui/package.json packages/ui/
RUN pnpm install --frozen-lockfile

FROM deps AS runner
COPY . .
ENV NODE_ENV=production
RUN addgroup -S nodejs && adduser -S worker -G nodejs
USER worker
CMD ["pnpm", "--filter", "@engage/worker", "start"]
