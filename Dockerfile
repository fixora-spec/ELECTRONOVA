FROM node:24-bookworm-slim AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY frontend/index.html frontend/privacidad.html frontend/condiciones.html frontend/vite.config.js ./
COPY frontend/public/favicon.ico ./public/favicon.ico
COPY frontend/src ./src
RUN npm run build

FROM node:24-bookworm-slim AS api
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY backend/src ./src
COPY --from=web /app/frontend/dist /app/frontend/dist
COPY --from=web /app/frontend/src/config/whatsapp.publico.json /app/frontend/src/config/whatsapp.publico.json
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
