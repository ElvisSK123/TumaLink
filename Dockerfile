# One image for the whole of TumaLink: the API also serves the built web app.
FROM node:22-slim
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --no-audit --no-fund

COPY . .
# Public Mapbox token for the browser map, baked into the web build (set it in the host's settings).
ARG VITE_MAPBOX_TOKEN
ENV VITE_MAPBOX_TOKEN=$VITE_MAPBOX_TOKEN
RUN npm run db:generate -w @tumalink/api && npm run build

ENV NODE_ENV=production \
    WEB_DIST_DIR=/app/frontend/dist \
    PORT=10000
EXPOSE 10000
WORKDIR /app/backend
# Apply new migrations and the reference data (both safe to repeat), then start.
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx ../database/seed.ts && node dist/server.js"]
