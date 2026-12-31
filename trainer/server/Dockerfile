# Build from the trainer folder:  docker build -f server/Dockerfile -t pokey .
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server/src ./src
COPY web /app/web
# Everything is compressed here, once, so that the small machine never spends minutes on it.
RUN node src/prepack.js /app/web /app/packed
# Accounts and history live here. Mount a persistent volume, or they are lost with the container.
# There is no VOLUME line on purpose: Railway refuses to build a Dockerfile that has one.
RUN mkdir /data && chown node:node /data
# Hosts hand over a new volume that only root may write to. The server makes it its own, then goes on as this user (src/step-down.js).
ENV HOST=0.0.0.0 PORT=8080 DATA_DIR=/data PACK_DIR=/app/packed RUN_AS=node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/healthz`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--disable-warning=ExperimentalWarning", "src/main.js"]
