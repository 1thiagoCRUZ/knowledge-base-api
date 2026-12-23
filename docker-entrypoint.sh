#!/bin/sh
# Aplica as migrations pendentes antes de subir a API.
# Para rodar migrations por fora (ex.: job de deploy), use RUN_MIGRATIONS=false.
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "Aplicando migrations..."
  node ./node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js
fi

exec "$@"
