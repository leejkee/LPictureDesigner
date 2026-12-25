plugins {
    id("com.android.application") version "8.8.2"
    id("com.android.library") version "8.8.2" apply false
    id("org.jetbrains.kotlin.android") version "2.1.10"
}

android {
    namespace = "dev.leejkee.lpicture"
    compileSdk = 35
    sourceSets["main"].assets.srcDir("../../apps/gui/dist")
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    defaultConfig {
        applicationId = "dev.leejkee.lpicture"
        minSdk = 31
        targetSdk = 35
        versionCode = 3
        versionName = "0.1.0-test.3"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(project(":renderer"))
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}

tasks.named("preBuild") {
    doFirst {
        check(file("../../apps/gui/dist/index.html").isFile) { "Run pnpm build before assembling Android" }
    }
}
