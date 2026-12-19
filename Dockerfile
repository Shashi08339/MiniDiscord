FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && mkdir /data && chown node:node /data
COPY public ./public
COPY server ./server
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 CHAT_DB=/data/mini.sqlite UPLOAD_DIR=/data/uploads
EXPOSE 8080
CMD ["node","server/server.js"]
