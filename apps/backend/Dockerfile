FROM node:20-alpine AS builder
RUN apk add --no-cache openssl

WORKDIR /app

COPY package.json ./
COPY packages ./packages
COPY apps/backend/package.json ./apps/backend/package.json
COPY apps/frontend/package.json ./apps/frontend/package.json

RUN npm install --workspaces --include-workspace-root

COPY tsconfig.base.json ./
COPY apps/backend ./apps/backend

RUN npm run build:packages
RUN npm run db:generate --workspace=@insurecore/backend
RUN npm run build --workspace=@insurecore/backend

FROM node:20-alpine AS runner
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/backend ./apps/backend

EXPOSE 4000
WORKDIR /app/apps/backend
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
