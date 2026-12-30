FROM node:24-alpine AS frontend
RUN npm install -g pnpm@11.25.0
WORKDIR /app/frontend
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY frontend/ ./
RUN pnpm run build

FROM node:24-alpine
RUN npm install -g pnpm@11.25.0
WORKDIR /app/backend
COPY backend/package.json backend/pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile
COPY backend/src ./src
COPY --from=frontend /app/frontend/dist /app/frontend/dist
ENV HOST=0.0.0.0 PUBLISHING_PORT=8011 DATA_DIR=/app/backend/data NODE_ENV=production
RUN mkdir -p data && chown -R node:node /app
USER node
EXPOSE 8011
CMD ["node","src/server.js"]
