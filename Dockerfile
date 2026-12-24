FROM node:20-bookworm-slim AS build

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/package-lock.json ./server/
COPY client/package.json client/package-lock.json ./client/
RUN npm ci \
  && npm --prefix server ci \
  && npm --prefix client ci

COPY . .
RUN npm --prefix client run build

FROM node:20-bookworm-slim AS runtime
WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/package-lock.json ./server/
RUN npm --prefix server ci --omit=dev

COPY --from=build /app/server/src ./server/src
COPY --from=build /app/client/dist ./client/dist

ENV NODE_ENV=production
EXPOSE 10000
CMD ["npm", "--prefix", "server", "start"]
