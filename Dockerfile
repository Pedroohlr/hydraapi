# syntax=docker/dockerfile:1.7
#
# Imagem de produção do Hydra (Next.js `output: "standalone"` + Prisma).
#
#   docker build -t hydra --build-arg APP_URL=https://seu-dominio.com.br .
#   docker run --env-file .env -p 3000:3000 hydra
#
# Debian slim (glibc + OpenSSL 3) nos três estágios: o Prisma detecta a mesma
# plataforma no build e no runtime (debian-openssl-3.0.x), então o schema não
# precisa de `binaryTargets` extra.

ARG NODE_VERSION=22

# ---------- base ----------
FROM node:${NODE_VERSION}-bookworm-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---------- deps: node_modules completo (inclui devDeps para o build) ----------
FROM base AS deps
COPY package.json package-lock.json ./
# O postinstall roda `prisma generate`, que precisa do schema.
COPY prisma ./prisma
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ---------- builder ----------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Só APP_URL entra no build (canonical/OG das páginas pré-renderizadas).
# Banco e segredos NÃO: são lidos em runtime. As páginas que precisam do banco
# no build (landing, /numero-virtual) caem no fallback e o ISR as refaz em
# até 5 minutos depois do deploy.
ARG APP_URL
ENV APP_URL=${APP_URL}
# Base pública da API (ex.: https://api.hydrapi.store/v1). Opcional.
ARG API_URL=""
ENV API_URL=${API_URL}
# Variáveis NEXT_PUBLIC_* são embutidas no bundle no build (não em runtime).
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=${NEXT_PUBLIC_TURNSTILE_SITE_KEY}
RUN npx prisma generate && npm run build

# ---------- runner ----------
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

ARG APP_VERSION=""
ENV APP_VERSION=${APP_VERSION}

# Servidor standalone + assets estáticos (o server.js serve public/ e
# .next/static quando estão ao lado dele).
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public

# Prisma: schema + migrations, CLI e engines para `migrate deploy` no boot, e
# o client gerado (garantido mesmo que o tracing do standalone não pegue).
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --from=builder --chown=node:node /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder --chown=node:node /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma

# Scripts operacionais (criar-admin) + tsx/esbuild para rodá-los no console
# do container, sem rede:
#   node node_modules/tsx/dist/cli.mjs --conditions=react-server #     scripts/criar-admin.ts email@dominio.com "Nome"
# criar-admin só depende de @prisma/client (acima) e bcryptjs.
COPY --from=builder --chown=node:node /app/scripts ./scripts
COPY --from=builder --chown=node:node /app/node_modules/bcryptjs ./node_modules/bcryptjs
COPY --from=builder --chown=node:node /app/node_modules/tsx ./node_modules/tsx
COPY --from=builder --chown=node:node /app/node_modules/esbuild ./node_modules/esbuild
COPY --from=builder --chown=node:node /app/node_modules/@esbuild ./node_modules/@esbuild

COPY --chown=node:node docker-entrypoint.sh ./docker-entrypoint.sh
# Working tree no Windows pode vir com CRLF; o sh não perdoa.
RUN sed -i 's/\r$//' ./docker-entrypoint.sh && chmod +x ./docker-entrypoint.sh \
 && mkdir -p .next/cache && chown -R node:node .next

# Usuário sem privilégios (uid 1000, já existe na imagem oficial do Node).
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["./docker-entrypoint.sh"]
