# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm install --ignore-scripts --no-audit --no-fund

COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
RUN npm run build -w @agentsphere/contracts

COPY apps/api apps/api
RUN npm run build -w @agentsphere/api

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/contracts ./packages/contracts
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/migrations ./apps/api/migrations

USER node
EXPOSE 4000
CMD ["sh", "-c", "node apps/api/dist/db/migrate-cli.js && node apps/api/dist/server.js"]
