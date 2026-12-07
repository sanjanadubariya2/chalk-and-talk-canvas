import org.springframework.boot.gradle.plugin.SpringBootPlugin

plugins {
    java
    id("org.springframework.boot") version "4.2.0"
    id("com.diffplug.spotless") version "8.12.0"
}

group = "com.chalkandtalk"
version = "0.1.0-SNAPSHOT"

// Exact versions. Everything else (Flyway, Hibernate, PostgreSQL driver, Testcontainers, Jackson, ...)
// is pinned transitively by the Spring Boot and Spring Modulith BOMs below.
val springModulithVersion = "2.2.0"
val springdocVersion = "3.2.1"
val googleJavaFormatVersion = "2.0.0"
// Not managed by the Spring Boot BOM. Required by Spring Security's Argon2PasswordEncoder.
val bouncyCastleVersion = "1.82"
// JSON Schema 2020-12 validator for canvas documents (A3-T3b). Apache-2.0. The 3.x line is built on
// Jackson 3 (tools.jackson), the same Jackson as Spring Boot 4; not managed by the Spring Boot BOM.
val jsonSchemaValidatorVersion = "3.0.9"
// Asset storage port, S3 adapter (A3-T4, ADR-007). Apache-2.0. Not managed by the Spring Boot BOM.
val awsSdkVersion = "2.60.0"
// PDF page count on upload (A3-T4). Apache-2.0.
val pdfboxVersion = "3.0.8"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(21)
    }
}

repositories {
    mavenCentral()
}

dependencies {
    implementation(platform(SpringBootPlugin.BOM_COORDINATES))
    implementation(platform("org.springframework.modulith:spring-modulith-bom:$springModulithVersion"))

    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.springframework.boot:spring-boot-starter-session-jdbc")
    implementation("org.bouncycastle:bcprov-jdk18on:$bouncyCastleVersion")
    implementation("com.networknt:json-schema-validator:$jsonSchemaValidatorVersion")
    implementation(platform("software.amazon.awssdk:bom:$awsSdkVersion"))
    implementation("software.amazon.awssdk:s3") {
        // Only the synchronous client is used (default Apache HTTP client); no Netty.
        exclude(group = "software.amazon.awssdk", module = "netty-nio-client")
    }
    implementation("org.apache.pdfbox:pdfbox:$pdfboxVersion")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.flywaydb:flyway-database-postgresql")
    implementation("org.springframework.modulith:spring-modulith-starter-core")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-api:$springdocVersion")
    runtimeOnly("org.postgresql:postgresql")
    // Prometheus metrics, served only on MANAGEMENT_PORT (application-metrics.yml). Managed by the BOM.
    runtimeOnly("io.micrometer:micrometer-registry-prometheus")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-security-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.springframework.modulith:spring-modulith-starter-test")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

// The canonical canvas JSON Schema (AR-T2) is copied onto the classpath at build time, never forked.
// CanvasSchemaCopyTest fails if the classpath copy differs from the file in contracts/.
val canvasSchemaFile = rootProject.layout.projectDirectory.file("../contracts/canvas/canvas-document.schema.json")
val canvasSchemaDoc = rootProject.layout.projectDirectory.file("../docs/architecture/canvas-document-schema.md")

tasks.processResources {
    from(canvasSchemaFile) {
        into("contracts/canvas")
    }
}

springBoot {
    // Feeds /actuator/info with build metadata.
    buildInfo()
}

tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    options.compilerArgs.addAll(listOf("-Xlint:all,-processing,-serial", "-Werror"))
}

val openApiExportTag = "openapi-export"

// Tests run in UTC like the application (see ChalkAndTalkApplication.main).
tasks.withType<Test>().configureEach {
    jvmArgs("-Duser.timezone=UTC")
    // Contract inputs read by tests: the schema (copy check) and the schema doc (canonical example).
    inputs.file(canvasSchemaFile).withPropertyName("canvasSchemaFile").withPathSensitivity(PathSensitivity.NONE)
    inputs.file(canvasSchemaDoc).withPropertyName("canvasSchemaDoc").withPathSensitivity(PathSensitivity.NONE)
    systemProperty("canvasSchema.contractFile", canvasSchemaFile.asFile.absolutePath)
    systemProperty("canvasSchema.docFile", canvasSchemaDoc.asFile.absolutePath)
}

tasks.test {
    useJUnitPlatform {
        excludeTags(openApiExportTag)
    }
}

// Writes the springdoc specification to <repo>/contracts/openapi/openapi.json (ADR-003).
// It boots the application against a Testcontainers PostgreSQL, so no running database is needed.
tasks.register<Test>("exportOpenApi") {
    group = "documentation"
    description = "Exports the OpenAPI specification to contracts/openapi/openapi.json."
    testClassesDirs = sourceSets.test.get().output.classesDirs
    classpath = sourceSets.test.get().runtimeClasspath
    useJUnitPlatform {
        includeTags(openApiExportTag)
    }
    val outputFile = rootProject.layout.projectDirectory.file("../contracts/openapi/openapi.json").asFile
    systemProperty("openapi.output", outputFile.absolutePath)
    outputs.file(outputFile)
    outputs.upToDateWhen { false }
}

// Local development only: bootRun reads ../infrastructure/.env (gitignored) so the app and
// docker compose share one set of local credentials. Production uses real environment variables.
tasks.bootRun {
    val envFile = rootProject.layout.projectDirectory.file("../infrastructure/.env").asFile
    if (envFile.isFile) {
        envFile.readLines()
            .map { it.trim() }
            .filter { it.isNotEmpty() && !it.startsWith("#") && it.contains("=") }
            .forEach { line ->
                val key = line.substringBefore("=").trim()
                val value = line.substringAfter("=").trim().removeSurrounding("\"")
                if (System.getenv(key) == null) {
                    environment(key, value)
                }
            }
    }
}

// The seeded E2E backend (docs/modules/backend/e2e.md): test classpath, Testcontainers PostgreSQL,
// the test-only stub AI provider and seed data. It never reads infrastructure/.env, so it cannot
// touch the development database.
tasks.bootTestRun {
    mainClass.set("com.chalkandtalk.e2e.E2eApplication")
}

spotless {
    java {
        googleJavaFormat(googleJavaFormatVersion)
        removeUnusedImports()
        trimTrailingWhitespace()
        endWithNewline()
    }
    kotlinGradle {
        target("*.gradle.kts")
        trimTrailingWhitespace()
        endWithNewline()
    }
}
