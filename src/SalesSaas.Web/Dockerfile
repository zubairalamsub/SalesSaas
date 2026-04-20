FROM node:22-alpine AS build
WORKDIR /src

COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund --prefer-offline

COPY angular.json tsconfig.json tsconfig.app.json tsconfig.spec.json ./
COPY public ./public
COPY src ./src

RUN npx ng build --configuration development

FROM nginx:alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist/sales-saas.web/browser /usr/share/nginx/html
EXPOSE 80
