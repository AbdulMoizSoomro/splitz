# =============================================================================
# SPLITZ Frontend User Dockerfile
# Optimized for Development and Production
# =============================================================================

# -----------------------------------------------------------------------------
# Stage 1: Dependencies
# -----------------------------------------------------------------------------
FROM node:22-alpine AS deps
WORKDIR /app
COPY frontend-user/package*.json ./
RUN npm ci

# -----------------------------------------------------------------------------
# Stage 2: Development (For live-reloading with bind mounts)
# -----------------------------------------------------------------------------
FROM node:22-alpine AS dev
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY frontend-user/package*.json ./
# Bind mounts will provide the rest of the source
CMD ["npm", "run", "dev", "--", "--host"]

# -----------------------------------------------------------------------------
# Stage 3: Builder (For production build)
# -----------------------------------------------------------------------------
FROM deps AS builder
WORKDIR /app
COPY frontend-user/ ./
# Where the browser finds the services. The runtime stage forwards these paths (nginx.conf.template).
ARG VITE_USER_SERVICE_URL=/api/user
ENV VITE_USER_SERVICE_URL=$VITE_USER_SERVICE_URL
ARG VITE_EXPENSE_SERVICE_URL=/api/expense
ENV VITE_EXPENSE_SERVICE_URL=$VITE_EXPENSE_SERVICE_URL
# Skip lint during build if needed, or keep it if production builds must be clean
RUN npm run build

# -----------------------------------------------------------------------------
# Stage 4: Runtime
# -----------------------------------------------------------------------------
# 1.27.3 or later: older versions cannot look up an upstream's name again (`resolve`).
FROM nginx:1.30-alpine AS runtime
# host:port of each service, as seen from this container
ENV USER_SERVICE_ADDR=user-service:8080 \
    EXPENSE_SERVICE_ADDR=expense-service:8081
# Makes the image provide NGINX_LOCAL_RESOLVERS, the container's own DNS servers
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY frontend-user/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
