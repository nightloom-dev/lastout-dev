# One image, two processes: `npm start -w @lastout/web` and `npm start -w @lastout/worker`.
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/core/package.json packages/core/
COPY packages/vibed/package.json packages/vibed/
RUN npm ci
COPY . .
# Next.js puts these two into the browser bundle at build time.
ARG NEXT_PUBLIC_PROGRAM_ID
ARG NEXT_PUBLIC_SITE_URL
RUN npm run build:web
ENV NODE_ENV=production
USER node
CMD ["npm", "start", "-w", "@lastout/web"]
