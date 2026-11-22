plugins {
    // Lets Gradle provision the Java 21 toolchain on machines (for example CI) that do not have one installed.
    id("org.gradle.toolchains.foojay-resolver-convention") version "1.0.0"
}

rootProject.name = "chalk-and-talk-backend"
