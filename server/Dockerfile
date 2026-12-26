# Rinde API. One stage, because the server runs TypeScript directly through
# tsx: there is no build output to carry between stages, and a second stage
# would only copy node_modules from the first.
FROM node:22-slim

ENV NODE_ENV=production
WORKDIR /app

# Dependencies first, so a code change does not reinstall them.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# Run as the image's own unprivileged user rather than root.
USER node

EXPOSE 8787
CMD ["npm", "start"]
