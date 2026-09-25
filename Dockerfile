# Лендинг — статика, сборка не нужна: nginx раздаёт файлы как есть.
# nginx-unprivileged работает от пользователя nginx (uid 101) и слушает 8080 — root не нужен.
FROM nginxinc/nginx-unprivileged:1.29-alpine
USER root
# Базовый образ отстаёт от исправлений Alpine — подтягиваем их при сборке
RUN apk upgrade --no-cache
USER 101
COPY --chown=101:101 nginx.conf /etc/nginx/conf.d/default.conf
COPY --chown=101:101 security-headers.conf /etc/nginx/security-headers.conf
COPY --chown=101:101 index.html privacy.html /usr/share/nginx/html/
COPY --chown=101:101 assets /usr/share/nginx/html/assets
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
