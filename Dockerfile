FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json server.mjs durations.json ./
COPY src ./src
COPY public ./public
COPY drizzle ./drizzle
RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production     BIND_HOST=0.0.0.0     PORT=8765     STUDY_DATABASE=/data/study.sqlite3     STUDY_KEY_FILE=/data/admin-key.txt
USER node
EXPOSE 8765
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s   CMD node -e "fetch('http://127.0.0.1:8765/api/state').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
