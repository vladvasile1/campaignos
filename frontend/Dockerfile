FROM node:24-alpine

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

COPY app/package.json app/package-lock.json ./

RUN npm ci

COPY app/ ./

ARG NEXT_PUBLIC_API_BASE_URL=/api
ARG NEXT_PUBLIC_USE_MOCK=false

ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
ENV NEXT_PUBLIC_USE_MOCK=${NEXT_PUBLIC_USE_MOCK}

RUN npm run build

ENV NODE_ENV=production

EXPOSE 3000

CMD ["npm", "run", "start"]