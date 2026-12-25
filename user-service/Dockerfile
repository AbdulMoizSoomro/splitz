# =============================================================================
# SPLITZ User Service Dockerfile
# Optimized for Development and Production
# =============================================================================

# Empty here, so a local build downloads its packages as usual. CI replaces this stage with its
# cached Maven repository (docker-compose.ci.yml).
FROM scratch AS m2

# -----------------------------------------------------------------------------
# Stage 1: Base / Dependency Cache
# -----------------------------------------------------------------------------
FROM maven:3.9.6-eclipse-temurin-21-alpine AS deps

WORKDIR /build

# Copy parent POM and config (rarely change)
COPY pom.xml /build/
COPY config /build/config

# Copy common-security (internal dependency)
COPY common-security/pom.xml /build/common-security/
COPY common-security/src /build/common-security/src

# Copy user-service POM
COPY user-service/pom.xml /build/user-service/

# Create stub for expense-service to satisfy parent module list
RUN mkdir -p /build/expense-service && \
    echo '<?xml version="1.0"?><project><modelVersion>4.0.0</modelVersion><parent><groupId>com.splitz</groupId><artifactId>splitz</artifactId><version>1.0-SNAPSHOT</version></parent><artifactId>expense-service</artifactId></project>' > /build/expense-service/pom.xml

COPY --from=m2 / /root/.m2/repository/

# Go-offline to cache dependencies. Skip common-security build here to focus on external deps.
# We build common-security and install it to local repo so user-service can find it.
RUN mvn install -pl common-security -am -DskipTests -B

# -----------------------------------------------------------------------------
# Stage 2: Development (For live-reloading with bind mounts)
# -----------------------------------------------------------------------------
FROM maven:3.9.6-eclipse-temurin-21-alpine AS dev
WORKDIR /app
COPY --from=deps /root/.m2 /root/.m2
COPY --from=deps /build /build
WORKDIR /build/user-service
# common-security is already installed into the local Maven cache (/root/.m2)
# during the Docker "deps" build stage, so there is no need to rebuild it at
# runtime. Rebuilding it here would race with expense-service on the shared
# bind-mounted /build/common-security/target directory. We simply run the app.
CMD ["sh", "-c", "mvn spring-boot:run -Dspring-boot.run.profiles=${SPRING_PROFILES_ACTIVE:-dev} -Dmaven.test.skip=true -Dcheckstyle.skip -Dspotless.skip"]

# -----------------------------------------------------------------------------
# Stage 3: Builder (For production JAR)
# -----------------------------------------------------------------------------
FROM deps AS builder
COPY user-service/src /build/user-service/src
WORKDIR /build/user-service
RUN mvn package -DskipTests -Dcheckstyle.skip -Dspotless.skip -B && \
    cp target/*.jar /build/app.jar && \
    java -Djarmode=layertools -jar /build/app.jar extract --destination /build/extracted

# -----------------------------------------------------------------------------
# Stage 4: Runtime
# -----------------------------------------------------------------------------
FROM eclipse-temurin:21-jre-alpine AS runtime
RUN addgroup --system --gid 1001 splitz && adduser --system --uid 1001 --ingroup splitz splitz
WORKDIR /app
COPY --from=builder /build/extracted/dependencies/ ./
COPY --from=builder /build/extracted/spring-boot-loader/ ./
COPY --from=builder /build/extracted/snapshot-dependencies/ ./
COPY --from=builder /build/extracted/application/ ./
USER splitz
# Without this the packaged default applies: `dev`, with an in-memory database and a published key.
ENV SPRING_PROFILES_ACTIVE=prod
EXPOSE 8080
ENV JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0"
ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS org.springframework.boot.loader.launch.JarLauncher"]
