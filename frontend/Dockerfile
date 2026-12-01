# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY frontend/ ./
# Only public configuration belongs in these build args. Empty API origin means same-domain.
ARG VITE_API_BASE_URL=""
ARG VITE_GOOGLE_CLIENT_ID=""
ARG VITE_PUBLIC_SITE_URL=""
RUN npm run build

FROM nginx:1.28-alpine
COPY deploy/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/frontend/dist/ /usr/share/nginx/html/
ENV NGINX_BACKEND_RESOLVER=127.0.0.11 NGINX_BACKEND_UPSTREAM=backend:8001 \
    NGINX_ENVSUBST_FILTER="^NGINX_BACKEND_(RESOLVER|UPSTREAM)$"
EXPOSE 80
