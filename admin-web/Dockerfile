FROM node:24-bookworm-slim AS build
WORKDIR /ui
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM nginx:stable-alpine
COPY --from=build /ui/dist /usr/share/nginx/html
COPY site.conf /etc/nginx/conf.d/default.conf
