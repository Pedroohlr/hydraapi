#!/bin/sh
# Sobe o Hydra: aplica as migrations pendentes e inicia o servidor standalone.
# `prisma migrate deploy` é idempotente e usa advisory lock no Postgres, então
# é seguro mesmo com mais de uma réplica subindo ao mesmo tempo.
set -e

if [ -z "$APP_VERSION" ]; then
  APP_VERSION="$(node -p "require('./package.json').version" 2>/dev/null || echo desconhecida)"
  export APP_VERSION
fi

if [ "${PULAR_MIGRATE:-0}" = "1" ]; then
  echo "[entrypoint] PULAR_MIGRATE=1 — migrations não aplicadas"
else
  echo "[entrypoint] aplicando migrations (prisma migrate deploy)"
  node node_modules/prisma/build/index.js migrate deploy --schema=prisma/schema.prisma
fi

echo "[entrypoint] iniciando Hydra ${APP_VERSION} na porta ${PORT:-3000}"
exec node server.js
