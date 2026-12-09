# --- deps: install once, reused by build and runtime-prune steps ---
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- build: compile TypeScript ---
FROM deps AS build
WORKDIR /app
COPY . .
RUN npm run build

# --- production deps only ---
FROM node:20-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# --- runtime image ---
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S app && adduser -S app -G app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json knexfile.js ./
COPY migrations ./migrations
COPY public ./public
USER app
EXPOSE 3000
CMD ["sh", "-c", "npx knex migrate:latest && node dist/server.js"]
