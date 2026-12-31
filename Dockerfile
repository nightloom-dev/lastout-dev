# One image, two processes; fly.toml has both commands. They start without npm, which does not pass the stop signal on.
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/core/package.json packages/core/
COPY packages/vibed/package.json packages/vibed/
RUN npm ci --no-audit --no-fund && npm cache clean --force
COPY . .
# Next.js puts these two into the browser bundle at build time; the worker reads the same values when it runs.
ARG NEXT_PUBLIC_PROGRAM_ID
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_PROGRAM_ID=$NEXT_PUBLIC_PROGRAM_ID NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN npm run build:web && rm -rf apps/web/.next/cache
ENV NODE_ENV=production
USER node
CMD ["node", "node_modules/next/dist/bin/next", "start", "apps/web"]
