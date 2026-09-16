FROM node:22-alpine AS build
WORKDIR /app

# Устанавливаем зависимости отдельным слоем
COPY package*.json ./
RUN npm ci

# Окружение фронта. Vite подставляет переменные НА СБОРКЕ, поэтому значение
# фиксируется здесь и в рантайме уже не меняется: правка `.env` на сервере
# затрагивает только API. Значение по умолчанию — прод: собранный образ
# предназначен для сервера, а тестовые кнопки должны прятаться сами.
ARG VITE_APP_ENV=Production
ENV VITE_APP_ENV=$VITE_APP_ENV

# Демо-режим (публичная витрина только для просмотра, без админки) — та же
# ловушка: подставляется на сборке, не в рантайме. По умолчанию выключен —
# обычный релизный образ демо-режима не содержит. Собрать демо-образ:
# `docker build --build-arg VITE_DEMO_MODE=true -t <tag>-demo .`
ARG VITE_DEMO_MODE=false
ENV VITE_DEMO_MODE=$VITE_DEMO_MODE

# Собираем приложение
COPY . .
RUN npm run build

FROM nginx:1.27-alpine AS final
# Конфиг вшиваем в образ: SPA history-fallback + прокси /api → api:8080.
# Без него nginx отдаёт дефолтный конфиг, и роутинг SPA ломается на F5.
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
