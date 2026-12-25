plugins {
    id("com.android.application") version "8.8.2"
    id("org.jetbrains.kotlin.android") version "2.1.10"
}

android {
    namespace = "dev.leejkee.lpicture"
    compileSdk = 35
    defaultConfig {
        applicationId = "dev.leejkee.lpicture"
        minSdk = 31
        targetSdk = 35
        versionCode = 1
        versionName = "0.1"
    }
}
