# syntax=docker/dockerfile:1
FROM node:20-alpine AS build
WORKDIR /app
COPY backend/package.json backend/package-lock.json* ./backend/
COPY shared ./shared
WORKDIR /app/backend
RUN npm install
COPY backend/ .
RUN npm run build

FROM node:20-alpine AS runtime
WORKDIR /app/backend
COPY --from=build /app/backend/package.json ./
COPY --from=build /app/backend/dist ./dist
COPY --from=build /app/shared ../shared
RUN npm install --omit=dev
EXPOSE 3001
CMD ["node", "dist/backend/src/server.js"]
