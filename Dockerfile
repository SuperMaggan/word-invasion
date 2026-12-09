FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY server ./server
ENV PORT=8080
EXPOSE 8080
CMD ["node", "node_modules/tsx/dist/cli.mjs", "server/index.ts"]
