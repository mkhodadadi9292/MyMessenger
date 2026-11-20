FROM node:22-slim AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

FROM kong:3.9
COPY kong/kong.yml /etc/kong/kong.yml
COPY kong/static.conf /etc/kong/static.conf
COPY --from=build /app/dist /usr/local/kong/static
ENV KONG_DATABASE=off \
    KONG_DECLARATIVE_CONFIG=/etc/kong/kong.yml \
    KONG_PROXY_LISTEN=0.0.0.0:8080 \
    KONG_ADMIN_LISTEN=off \
    KONG_ADMIN_GUI_LISTEN=off \
    KONG_STATUS_LISTEN=off \
    KONG_NGINX_HTTP_INCLUDE=/etc/kong/static.conf \
    KONG_UNTRUSTED_LUA=sandbox \
    KONG_UNTRUSTED_LUA_SANDBOX_REQUIRES=kong.plugins.jwt.jwt_parser \
    KONG_PROXY_ACCESS_LOG=/dev/stdout \
    KONG_PROXY_ERROR_LOG=/dev/stderr
EXPOSE 8080
