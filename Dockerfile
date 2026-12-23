# --- build: compila o TypeScript e deixa só as dependências de produção ---
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# --- runtime: imagem enxuta, sem ferramentas de build, rodando como usuário comum ---
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=3000 \
    UPLOADS_DIR=/data/uploads \
    BACKUP_DIR=/data/backups
WORKDIR /app
# tini repassa SIGTERM ao Node (shutdown limpo) e recolhe processos zumbis.
RUN apk add --no-cache tini \
 && mkdir -p /data/uploads /data/backups \
 && chown -R node:node /data
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json docker-entrypoint.sh ./
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/sbin/tini", "--", "sh", "./docker-entrypoint.sh"]
CMD ["node", "dist/main"]
