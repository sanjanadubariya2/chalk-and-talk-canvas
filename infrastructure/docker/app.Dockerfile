# syntax=docker/dockerfile:1
#
# Chalk-and-Talk Canvas production image: the Spring Boot backend, which also serves the built web
# app from the same origin (system architecture, "Single-image deployment"). See
# docs/modules/backend/operations.md.
#
# Build from the repository root (the build context must contain frontend/ and backend/):
#   docker build -f infrastructure/docker/app.Dockerfile -t chalk-and-talk:local .
# app.Dockerfile.dockerignore (next to this file) limits the context.
#
# The image holds no credentials and no configuration beyond safe defaults. Everything
# environment-specific comes from environment variables at run time (infrastructure/.env.prod.example).

ARG NODE_IMAGE=node:24-slim
ARG JDK_IMAGE=eclipse-temurin:21-jdk-noble
ARG JRE_IMAGE=eclipse-temurin:21-jre-noble

# ---- 1. The web app (frontend/apps/web/dist)
FROM ${NODE_IMAGE} AS web
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /src/frontend
# The pnpm version comes from packageManager in package.json (corepack).
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm fetch
COPY frontend/ ./
RUN pnpm install --frozen-lockfile --offline && pnpm build

# ---- 2. The backend jar, unpacked for a faster start
FROM ${JDK_IMAGE} AS api
WORKDIR /src/backend
COPY backend/gradlew backend/gradle.properties backend/settings.gradle.kts backend/build.gradle.kts ./
COPY backend/gradle ./gradle
# A Windows checkout may have CRLF line endings in gradlew; the shell needs LF.
RUN sed -i "s/\r$//" gradlew && chmod +x gradlew \
 && ./gradlew --no-daemon --quiet dependencies > /dev/null
# The canonical canvas JSON Schema is copied onto the classpath at build time (build.gradle.kts).
COPY contracts/canvas /src/contracts/canvas
COPY backend/src ./src
RUN ./gradlew --no-daemon bootJar \
 && cp "$(ls build/libs/*.jar | grep -v -- '-plain.jar$')" build/app.jar \
 && java -Djarmode=tools -jar build/app.jar extract --destination build/extracted

# ---- 3. Runtime: JRE only, non-root
FROM ${JRE_IMAGE}
RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app \
 && mkdir -p /var/lib/chalkandtalk/assets \
 && chown app:app /var/lib/chalkandtalk/assets
WORKDIR /app
# Dependencies change less often than the application: separate layers.
COPY --from=api /src/backend/build/extracted/lib/ ./lib/
COPY --from=api /src/backend/build/extracted/app.jar ./app.jar
COPY --from=web /src/frontend/apps/web/dist/ ./web/
ENV SERVER_PORT=8080 \
    SPA_ROOT=/app/web \
    STORAGE_FILESYSTEM_ROOT=/var/lib/chalkandtalk/assets \
    JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
USER 10001:10001
EXPOSE 8080
VOLUME ["/var/lib/chalkandtalk/assets"]
# /actuator/health includes the database check: it is the health check and the readiness signal.
HEALTHCHECK --interval=15s --timeout=5s --start-period=120s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${SERVER_PORT}/actuator/health" > /dev/null || exit 1
# exec: java is PID 1 and gets SIGTERM, so shutdown is graceful.
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
