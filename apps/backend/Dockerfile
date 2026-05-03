FROM node:20-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json tsconfig.json ./
COPY scripts ./scripts
COPY apps/frontend/package.json apps/frontend/package.json
COPY apps/backend/package.json apps/backend/package.json
COPY packages/shared/package.json packages/shared/package.json

RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN npm run build --workspace @profitkeeper/shared
RUN node node_modules/typescript/bin/tsc --project apps/backend/tsconfig.docker.json
RUN npm prune --omit=dev

FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000

RUN addgroup -S nodejs && adduser -S fastify -G nodejs

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/package-lock.json ./package-lock.json
COPY --from=builder /app/node_modules ./node_modules
RUN rm -rf ./node_modules/@profitkeeper/shared && mkdir -p ./node_modules/@profitkeeper/shared
COPY --from=builder /app/apps/backend/package.json ./apps/backend/package.json
COPY --from=builder /app/apps/backend/dist-docker ./apps/backend/dist-docker
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./node_modules/@profitkeeper/shared/package.json
COPY --from=builder /app/packages/shared/dist ./node_modules/@profitkeeper/shared/dist

USER fastify

EXPOSE 4000

CMD ["node", "apps/backend/dist-docker/apps/backend/src/server.js"]
