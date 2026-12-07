FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY server ./server
ENV PORT=8080
EXPOSE 8080
CMD ["npx", "tsx", "server/index.ts"]
