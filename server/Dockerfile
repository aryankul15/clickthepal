FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .

RUN mkdir -p user_cache

EXPOSE 8787

CMD ["node", "index.js"]
